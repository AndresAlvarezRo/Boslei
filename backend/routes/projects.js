const express = require("express");
const { pool } = require("../db");
const { authenticate } = require("../auth");
const { syncProject, SyncError } = require("../services/sync");
const { NotionError } = require("../services/notion");

const router = express.Router();
router.use(authenticate);

// Helper: make sure the caller can see this project (owner or member of its workspace)
async function assertProjectAccess(projectId, userId) {
  const r = await pool.query(
    `SELECT p.*, w.owner_id AS workspace_owner
       FROM boslei_projects p
       JOIN boslei_workspaces w ON w.id = p.workspace_id
       LEFT JOIN boslei_workspace_members m
         ON m.workspace_id = w.id AND m.user_id = $2
      WHERE p.id = $1 AND (w.owner_id = $2 OR m.user_id = $2)`,
    [projectId, userId]
  );
  return r.rows[0] || null;
}

// Helper: derive a project short-key from name
function deriveKey(name) {
  const parts = name.trim().toUpperCase().split(/\s+/).filter(Boolean);
  let k = parts.length >= 2
    ? parts.map(p => p[0]).join("").slice(0, 4)
    : parts[0].slice(0, 4);
  return k || "PRJ";
}

// List projects (optionally filtered by workspace)
router.get("/", async (req, res) => {
  const { workspaceId } = req.query;
  const params = [req.user.id];
  let where = `(w.owner_id = $1 OR m.user_id = $1)`;
  if (workspaceId) {
    params.push(workspaceId);
    where += ` AND w.id = $${params.length}`;
  }
  const r = await pool.query(
    `SELECT p.*,
            w.name AS workspace_name,
            (SELECT COUNT(*) FROM boslei_tickets t WHERE t.project_id = p.id) AS ticket_count,
            (SELECT COUNT(*) FROM boslei_tickets t
               JOIN boslei_columns c ON c.id = t.column_id
              WHERE t.project_id = p.id AND c.is_done = TRUE) AS done_count,
            (SELECT COUNT(*) FROM boslei_sprints s
              WHERE s.project_id = p.id AND s.status = 'active') AS active_sprints
       FROM boslei_projects p
       JOIN boslei_workspaces w ON w.id = p.workspace_id
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
      WHERE ${where}
      ORDER BY p.created_at DESC`,
    params
  );
  res.json({ projects: r.rows });
});

// Create a project — optionally apply a template blueprint
router.post("/", async (req, res) => {
  const { workspaceId, name, description, color, icon, source, sourceRef, integrationId, methodology, templateId } = req.body || {};
  if (!workspaceId || !name) return res.status(400).json({ error: "workspaceId and name are required" });

  // If wiring an integration, verify it belongs to the caller and matches the provider.
  if (integrationId) {
    const intg = await pool.query(
      `SELECT provider FROM boslei_integrations WHERE id = $1 AND user_id = $2`,
      [integrationId, req.user.id]
    );
    if (!intg.rows[0]) return res.status(400).json({ error: "integration not found" });
    if (source && source !== "native" && intg.rows[0].provider !== source) {
      return res.status(400).json({ error: `integration provider (${intg.rows[0].provider}) does not match source (${source})` });
    }
  }

  const wsOk = await pool.query(
    `SELECT id FROM boslei_workspaces w
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $2
      WHERE w.id = $1 AND (w.owner_id = $2 OR m.user_id = $2)`,
    [workspaceId, req.user.id]
  );
  if (wsOk.rows.length === 0) return res.status(403).json({ error: "no access to workspace" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const key = deriveKey(name);
    // Make the key unique within the workspace by suffixing a number if needed
    const keyProbe = await client.query(
      `SELECT key FROM boslei_projects WHERE workspace_id = $1 AND key LIKE $2`,
      [workspaceId, key + "%"]
    );
    let finalKey = key;
    if (keyProbe.rows.length > 0) finalKey = key + (keyProbe.rows.length + 1);

    const proj = await client.query(
      `INSERT INTO boslei_projects (workspace_id, name, key, description, color, icon,
                                    source, source_ref, integration_id, methodology, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        workspaceId,
        name.trim(),
        finalKey,
        description || null,
        color || "#34d399",
        icon || "📦",
        source || "native",
        sourceRef || null,
        integrationId || null,
        methodology || "kanban",
        req.user.id,
      ]
    );
    const project = proj.rows[0];

    // Apply template blueprint if provided, otherwise seed a default board
    let blueprint = null;
    if (templateId) {
      const tpl = await client.query(
        `SELECT blueprint FROM boslei_templates
          WHERE id = $1 AND (owner_id = $2 OR owner_id IS NULL)`,
        [templateId, req.user.id]
      );
      if (tpl.rows[0]) blueprint = tpl.rows[0].blueprint;
    }
    if (!blueprint) {
      blueprint = {
        columns: [
          { name: "Por hacer",  color: "#94a3b8", is_done: false },
          { name: "En progreso", color: "#3b82f6", is_done: false },
          { name: "Hecho",       color: "#22c55e", is_done: true  },
        ],
        labels:  [],
        sprints: [],
        tickets: [],
      };
    }

    // Create columns
    const colMap = {};
    for (let i = 0; i < (blueprint.columns || []).length; i++) {
      const c = blueprint.columns[i];
      const ins = await client.query(
        `INSERT INTO boslei_columns (project_id, name, color, position, is_done)
         VALUES ($1,$2,$3,$4,$5) RETURNING id, name`,
        [project.id, c.name, c.color || "#64748b", i, !!c.is_done]
      );
      colMap[ins.rows[0].name] = ins.rows[0].id;
    }

    // Create labels
    for (const l of blueprint.labels || []) {
      await client.query(
        `INSERT INTO boslei_labels (project_id, name, color) VALUES ($1,$2,$3)`,
        [project.id, l.name, l.color || "#64748b"]
      );
    }

    // Create sprints
    const sprintMap = {};
    for (const s of blueprint.sprints || []) {
      const startOffset = Number(s.starts_at_offset ?? 0);
      const endOffset = Number(s.ends_at_offset ?? 14);
      const ins = await client.query(
        `INSERT INTO boslei_sprints (project_id, name, goal, status, starts_at, ends_at)
         VALUES ($1,$2,$3,$4, CURRENT_DATE + ($5 || ' day')::interval, CURRENT_DATE + ($6 || ' day')::interval)
         RETURNING id, name`,
        [project.id, s.name, s.goal || null, s.status || "planned", String(startOffset), String(endOffset)]
      );
      sprintMap[ins.rows[0].name] = ins.rows[0].id;
    }

    // Create tickets
    let num = 1;
    for (const t of blueprint.tickets || []) {
      await client.query(
        `INSERT INTO boslei_tickets (project_id, ticket_num, title, type, priority, column_id, sprint_id, reporter_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          project.id, num++,
          t.title,
          t.type || "task",
          t.priority || "medium",
          colMap[t.column] || null,
          sprintMap[t.sprint] || null,
          req.user.id,
        ]
      );
    }
    await client.query(
      `UPDATE boslei_projects SET next_ticket_num = $1 WHERE id = $2`,
      [num, project.id]
    );

    await client.query("COMMIT");
    res.status(201).json({ project });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[boslei] create project:", err);
    res.status(500).json({ error: "failed to create project" });
  } finally {
    client.release();
  }
});

// Project detail — includes columns, labels, sprints, tickets
router.get("/:id", async (req, res) => {
  const project = await assertProjectAccess(req.params.id, req.user.id);
  if (!project) return res.status(404).json({ error: "not found" });

  const [cols, labels, sprints, tickets] = await Promise.all([
    pool.query(`SELECT * FROM boslei_columns WHERE project_id = $1 ORDER BY position ASC`, [project.id]),
    pool.query(`SELECT * FROM boslei_labels  WHERE project_id = $1 ORDER BY name ASC`,     [project.id]),
    pool.query(`SELECT * FROM boslei_sprints WHERE project_id = $1 ORDER BY starts_at ASC NULLS LAST`, [project.id]),
    pool.query(
      `SELECT t.*,
              a.username AS assignee_username,
              r.username AS reporter_username,
              COALESCE(
                (SELECT json_agg(json_build_object('id',l.id,'name',l.name,'color',l.color))
                   FROM boslei_ticket_labels tl
                   JOIN boslei_labels l ON l.id = tl.label_id
                  WHERE tl.ticket_id = t.id),
                '[]'::json) AS labels,
              (SELECT COUNT(*) FROM boslei_comments c WHERE c.ticket_id = t.id) AS comment_count
         FROM boslei_tickets t
         LEFT JOIN users a ON a.id = t.assignee_id
         LEFT JOIN users r ON r.id = t.reporter_id
        WHERE t.project_id = $1
        ORDER BY t.position ASC, t.ticket_num ASC`,
      [project.id]
    ),
  ]);

  res.json({
    project,
    columns: cols.rows,
    labels:  labels.rows,
    sprints: sprints.rows,
    tickets: tickets.rows,
  });
});

router.put("/:id", async (req, res) => {
  const project = await assertProjectAccess(req.params.id, req.user.id);
  if (!project) return res.status(404).json({ error: "not found" });
  const { name, description, color, icon, methodology, status } = req.body || {};
  const r = await pool.query(
    `UPDATE boslei_projects
        SET name = COALESCE($1,name),
            description = COALESCE($2,description),
            color = COALESCE($3,color),
            icon = COALESCE($4,icon),
            methodology = COALESCE($5,methodology),
            status = COALESCE($6,status)
      WHERE id = $7
      RETURNING *`,
    [name || null, description || null, color || null, icon || null, methodology || null, status || null, project.id]
  );
  res.json({ project: r.rows[0] });
});

router.delete("/:id", async (req, res) => {
  const project = await assertProjectAccess(req.params.id, req.user.id);
  if (!project) return res.status(404).json({ error: "not found" });
  if (project.created_by !== req.user.id && project.workspace_owner !== req.user.id) {
    return res.status(403).json({ error: "only the creator or workspace owner can delete" });
  }
  await pool.query(`DELETE FROM boslei_projects WHERE id = $1`, [project.id]);
  res.json({ success: true });
});

// ── Columns ───────────────────────────────────────────────────
router.post("/:id/columns", async (req, res) => {
  const project = await assertProjectAccess(req.params.id, req.user.id);
  if (!project) return res.status(404).json({ error: "not found" });
  const { name, color, is_done } = req.body || {};
  if (!name) return res.status(400).json({ error: "name required" });
  const pos = await pool.query(`SELECT COALESCE(MAX(position),-1)+1 AS p FROM boslei_columns WHERE project_id = $1`, [project.id]);
  const r = await pool.query(
    `INSERT INTO boslei_columns (project_id, name, color, position, is_done)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [project.id, name, color || "#64748b", pos.rows[0].p, !!is_done]
  );
  res.status(201).json({ column: r.rows[0] });
});

router.put("/:id/columns/:colId", async (req, res) => {
  const project = await assertProjectAccess(req.params.id, req.user.id);
  if (!project) return res.status(404).json({ error: "not found" });
  const { name, color, is_done, position } = req.body || {};
  const r = await pool.query(
    `UPDATE boslei_columns
        SET name = COALESCE($1,name),
            color = COALESCE($2,color),
            is_done = COALESCE($3,is_done),
            position = COALESCE($4,position)
      WHERE id = $5 AND project_id = $6
      RETURNING *`,
    [name ?? null, color ?? null, typeof is_done === "boolean" ? is_done : null, typeof position === "number" ? position : null, req.params.colId, project.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "column not found" });
  res.json({ column: r.rows[0] });
});

router.delete("/:id/columns/:colId", async (req, res) => {
  const project = await assertProjectAccess(req.params.id, req.user.id);
  if (!project) return res.status(404).json({ error: "not found" });
  await pool.query(`DELETE FROM boslei_columns WHERE id = $1 AND project_id = $2`, [req.params.colId, project.id]);
  res.json({ success: true });
});

// ── Labels ────────────────────────────────────────────────────
router.post("/:id/labels", async (req, res) => {
  const project = await assertProjectAccess(req.params.id, req.user.id);
  if (!project) return res.status(404).json({ error: "not found" });
  const { name, color } = req.body || {};
  if (!name) return res.status(400).json({ error: "name required" });
  try {
    const r = await pool.query(
      `INSERT INTO boslei_labels (project_id, name, color) VALUES ($1,$2,$3) RETURNING *`,
      [project.id, name, color || "#64748b"]
    );
    res.status(201).json({ label: r.rows[0] });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: "label exists" });
    throw err;
  }
});

router.delete("/:id/labels/:labelId", async (req, res) => {
  const project = await assertProjectAccess(req.params.id, req.user.id);
  if (!project) return res.status(404).json({ error: "not found" });
  await pool.query(`DELETE FROM boslei_labels WHERE id = $1 AND project_id = $2`, [req.params.labelId, project.id]);
  res.json({ success: true });
});

// ── Sync with external provider ───────────────────────────────────
// POST /api/projects/:id/sync  body: { integrationId?, direction: 'pull'|'push'|'both' }
// integrationId is optional — falls back to the one stored on the project.
router.post("/:id/sync", async (req, res) => {
  const { integrationId, direction = "pull" } = req.body || {};
  try {
    const result = await syncProject({
      projectId:     Number(req.params.id),
      integrationId: integrationId ? Number(integrationId) : null,
      userId:        req.user.id,
      direction,
    });
    res.json({ success: true, result });
  } catch (err) {
    if (err instanceof SyncError)   return res.status(err.status).json({ error: err.message });
    if (err instanceof NotionError) return res.status(502).json({ error: err.message });
    console.error("[boslei] sync:", err);
    res.status(500).json({ error: err.message || "sync failed" });
  }
});

module.exports = router;
