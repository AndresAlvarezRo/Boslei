const express = require("express");
const { pool } = require("../db");
const { authenticate } = require("../auth");

const router = express.Router();
router.use(authenticate);

async function assertTicketAccess(ticketId, userId) {
  const r = await pool.query(
    `SELECT t.*, p.workspace_id, w.owner_id AS workspace_owner
       FROM boslei_tickets t
       JOIN boslei_projects p ON p.id = t.project_id
       JOIN boslei_workspaces w ON w.id = p.workspace_id
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $2
      WHERE t.id = $1 AND (w.owner_id = $2 OR m.user_id = $2)`,
    [ticketId, userId]
  );
  return r.rows[0] || null;
}

async function projectBelongsToUser(projectId, userId) {
  const r = await pool.query(
    `SELECT p.id FROM boslei_projects p
       JOIN boslei_workspaces w ON w.id = p.workspace_id
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $2
      WHERE p.id = $1 AND (w.owner_id = $2 OR m.user_id = $2)`,
    [projectId, userId]
  );
  return r.rows.length > 0;
}

async function logActivity(projectId, ticketId, actorId, verb, meta = {}) {
  try {
    await pool.query(
      `INSERT INTO boslei_activity (project_id, ticket_id, actor_id, verb, meta)
       VALUES ($1,$2,$3,$4,$5)`,
      [projectId, ticketId, actorId, verb, meta]
    );
  } catch (err) {
    console.error("[boslei] activity log:", err);
  }
}

// Create a ticket
router.post("/", async (req, res) => {
  const { projectId, title, description, type, priority, columnId, sprintId, assigneeId, dueDate, estimate, labelIds, parentId } = req.body || {};
  if (!projectId || !title) return res.status(400).json({ error: "projectId and title required" });
  if (!(await projectBelongsToUser(projectId, req.user.id))) return res.status(403).json({ error: "no access" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const numRow = await client.query(
      `UPDATE boslei_projects SET next_ticket_num = next_ticket_num + 1
         WHERE id = $1 RETURNING next_ticket_num - 1 AS num`,
      [projectId]
    );
    const num = numRow.rows[0].num;

    // Default to the first column if none provided
    let col = columnId || null;
    if (!col) {
      const c = await client.query(
        `SELECT id FROM boslei_columns WHERE project_id = $1 ORDER BY position ASC LIMIT 1`,
        [projectId]
      );
      col = c.rows[0]?.id || null;
    }

    const posRow = await client.query(
      `SELECT COALESCE(MAX(position), -1) + 1 AS p FROM boslei_tickets WHERE column_id = $1`,
      [col]
    );

    const ins = await client.query(
      `INSERT INTO boslei_tickets
        (project_id, ticket_num, title, description, type, priority, column_id, sprint_id, parent_id, assignee_id, reporter_id, due_date, estimate, position)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING *`,
      [
        projectId, num, title, description || null,
        type || "task", priority || "medium",
        col, sprintId || null, parentId || null,
        assigneeId || null, req.user.id,
        dueDate || null, estimate || null, posRow.rows[0].p,
      ]
    );
    const ticket = ins.rows[0];

    if (Array.isArray(labelIds) && labelIds.length) {
      const rows = labelIds.map((id) => `(${ticket.id}, ${Number(id)})`).join(",");
      await client.query(
        `INSERT INTO boslei_ticket_labels (ticket_id, label_id) VALUES ${rows} ON CONFLICT DO NOTHING`
      );
    }
    await client.query("COMMIT");
    logActivity(projectId, ticket.id, req.user.id, "created", { title });
    res.status(201).json({ ticket });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[boslei] create ticket:", err);
    res.status(500).json({ error: "failed" });
  } finally {
    client.release();
  }
});

// Get a single ticket (with comments)
router.get("/:id", async (req, res) => {
  const ticket = await assertTicketAccess(req.params.id, req.user.id);
  if (!ticket) return res.status(404).json({ error: "not found" });
  const [comments, labels] = await Promise.all([
    pool.query(
      `SELECT c.*, u.username AS author_username
         FROM boslei_comments c JOIN users u ON u.id = c.author_id
        WHERE c.ticket_id = $1 ORDER BY c.created_at ASC`,
      [ticket.id]
    ),
    pool.query(
      `SELECT l.* FROM boslei_ticket_labels tl JOIN boslei_labels l ON l.id = tl.label_id WHERE tl.ticket_id = $1`,
      [ticket.id]
    ),
  ]);
  res.json({ ticket, comments: comments.rows, labels: labels.rows });
});

// Update a ticket (any subset of fields)
router.put("/:id", async (req, res) => {
  const ticket = await assertTicketAccess(req.params.id, req.user.id);
  if (!ticket) return res.status(404).json({ error: "not found" });

  const fields = ["title","description","type","priority","status","column_id","sprint_id","assignee_id","due_date","estimate","progress","position"];
  const body = req.body || {};
  const sets = [];
  const vals = [];
  for (const f of fields) {
    const camel = f.replace(/_(.)/g, (_, c) => c.toUpperCase());
    if (body[camel] !== undefined || body[f] !== undefined) {
      const v = body[camel] !== undefined ? body[camel] : body[f];
      vals.push(v);
      sets.push(`${f} = $${vals.length}`);
    }
  }
  // Track moves to a done column
  if (body.columnId !== undefined || body.column_id !== undefined) {
    const colId = body.columnId ?? body.column_id;
    const c = await pool.query(`SELECT is_done FROM boslei_columns WHERE id = $1`, [colId]);
    if (c.rows[0]?.is_done) {
      vals.push(new Date());
      sets.push(`completed_at = $${vals.length}`);
    } else {
      sets.push(`completed_at = NULL`);
    }
  }
  if (sets.length === 0) return res.json({ ticket });

  vals.push(ticket.id);
  const r = await pool.query(
    `UPDATE boslei_tickets SET ${sets.join(", ")} WHERE id = $${vals.length} RETURNING *`,
    vals
  );
  logActivity(ticket.project_id, ticket.id, req.user.id, "updated", body);
  res.json({ ticket: r.rows[0] });
});

// Delete
router.delete("/:id", async (req, res) => {
  const ticket = await assertTicketAccess(req.params.id, req.user.id);
  if (!ticket) return res.status(404).json({ error: "not found" });
  await pool.query(`DELETE FROM boslei_tickets WHERE id = $1`, [ticket.id]);
  logActivity(ticket.project_id, null, req.user.id, "deleted", { ticket_num: ticket.ticket_num, title: ticket.title });
  res.json({ success: true });
});

// Set labels on a ticket (replace)
router.put("/:id/labels", async (req, res) => {
  const ticket = await assertTicketAccess(req.params.id, req.user.id);
  if (!ticket) return res.status(404).json({ error: "not found" });
  const { labelIds } = req.body || {};
  if (!Array.isArray(labelIds)) return res.status(400).json({ error: "labelIds array required" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM boslei_ticket_labels WHERE ticket_id = $1`, [ticket.id]);
    if (labelIds.length) {
      const rows = labelIds.map((id) => `(${ticket.id}, ${Number(id)})`).join(",");
      await client.query(`INSERT INTO boslei_ticket_labels (ticket_id, label_id) VALUES ${rows} ON CONFLICT DO NOTHING`);
    }
    await client.query("COMMIT");
    res.json({ success: true });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[boslei] set labels:", err);
    res.status(500).json({ error: "failed" });
  } finally {
    client.release();
  }
});

// ── Comments ──────────────────────────────────────────────────
router.post("/:id/comments", async (req, res) => {
  const ticket = await assertTicketAccess(req.params.id, req.user.id);
  if (!ticket) return res.status(404).json({ error: "not found" });
  const { body } = req.body || {};
  if (!body || !body.trim()) return res.status(400).json({ error: "body required" });
  const r = await pool.query(
    `INSERT INTO boslei_comments (ticket_id, author_id, body) VALUES ($1,$2,$3) RETURNING *`,
    [ticket.id, req.user.id, body.trim()]
  );
  const out = { ...r.rows[0], author_username: req.user.username };
  logActivity(ticket.project_id, ticket.id, req.user.id, "commented", { body: body.slice(0, 80) });
  res.status(201).json({ comment: out });
});

router.delete("/:id/comments/:commentId", async (req, res) => {
  const ticket = await assertTicketAccess(req.params.id, req.user.id);
  if (!ticket) return res.status(404).json({ error: "not found" });
  const r = await pool.query(
    `DELETE FROM boslei_comments WHERE id = $1 AND ticket_id = $2 AND author_id = $3 RETURNING id`,
    [req.params.commentId, ticket.id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "not found" });
  res.json({ success: true });
});

// ── Bulk reorder within a column (for drag and drop) ─────────
router.post("/reorder", async (req, res) => {
  const { columnId, orderedIds } = req.body || {};
  if (!columnId || !Array.isArray(orderedIds)) return res.status(400).json({ error: "columnId and orderedIds required" });
  // Access check: make sure the column belongs to a project the user can see
  const colCheck = await pool.query(
    `SELECT c.project_id FROM boslei_columns c
       JOIN boslei_projects p ON p.id = c.project_id
       JOIN boslei_workspaces w ON w.id = p.workspace_id
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $2
      WHERE c.id = $1 AND (w.owner_id = $2 OR m.user_id = $2)`,
    [columnId, req.user.id]
  );
  if (colCheck.rows.length === 0) return res.status(404).json({ error: "column not found" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (let i = 0; i < orderedIds.length; i++) {
      await client.query(
        `UPDATE boslei_tickets SET column_id = $1, position = $2 WHERE id = $3`,
        [columnId, i, orderedIds[i]]
      );
    }
    await client.query("COMMIT");
    res.json({ success: true });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[boslei] reorder:", err);
    res.status(500).json({ error: "failed" });
  } finally {
    client.release();
  }
});

module.exports = router;
