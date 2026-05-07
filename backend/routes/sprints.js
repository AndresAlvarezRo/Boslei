const express = require("express");
const { pool } = require("../db");
const { authenticate } = require("../auth");

const router = express.Router();
router.use(authenticate);

async function projectAccess(projectId, userId) {
  const r = await pool.query(
    `SELECT p.id FROM boslei_projects p
       JOIN boslei_workspaces w ON w.id = p.workspace_id
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $2
      WHERE p.id = $1 AND (w.owner_id = $2 OR m.user_id = $2)`,
    [projectId, userId]
  );
  return r.rows.length > 0;
}

async function sprintAccess(sprintId, userId) {
  const r = await pool.query(
    `SELECT s.*, p.id AS pid FROM boslei_sprints s
       JOIN boslei_projects p ON p.id = s.project_id
       JOIN boslei_workspaces w ON w.id = p.workspace_id
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $2
      WHERE s.id = $1 AND (w.owner_id = $2 OR m.user_id = $2)`,
    [sprintId, userId]
  );
  return r.rows[0] || null;
}

// List sprints (optionally by project)
router.get("/", async (req, res) => {
  const { projectId } = req.query;
  const params = [req.user.id];
  let where = `(w.owner_id = $1 OR m.user_id = $1)`;
  if (projectId) { params.push(projectId); where += ` AND s.project_id = $${params.length}`; }
  const r = await pool.query(
    `SELECT s.*,
            p.name AS project_name, p.color AS project_color,
            (SELECT COUNT(*) FROM boslei_tickets t WHERE t.sprint_id = s.id) AS ticket_count,
            (SELECT COUNT(*) FROM boslei_tickets t
               JOIN boslei_columns c ON c.id = t.column_id
              WHERE t.sprint_id = s.id AND c.is_done = TRUE) AS done_count
       FROM boslei_sprints s
       JOIN boslei_projects p ON p.id = s.project_id
       JOIN boslei_workspaces w ON w.id = p.workspace_id
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
      WHERE ${where}
      ORDER BY s.starts_at DESC NULLS LAST`,
    params
  );
  res.json({ sprints: r.rows });
});

router.post("/", async (req, res) => {
  const { projectId, name, goal, startsAt, endsAt, status } = req.body || {};
  if (!projectId || !name) return res.status(400).json({ error: "projectId and name required" });
  if (!(await projectAccess(projectId, req.user.id))) return res.status(403).json({ error: "no access" });
  const r = await pool.query(
    `INSERT INTO boslei_sprints (project_id, name, goal, status, starts_at, ends_at)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [projectId, name, goal || null, status || "planned", startsAt || null, endsAt || null]
  );
  res.status(201).json({ sprint: r.rows[0] });
});

router.put("/:id", async (req, res) => {
  const s = await sprintAccess(req.params.id, req.user.id);
  if (!s) return res.status(404).json({ error: "not found" });
  const { name, goal, status, startsAt, endsAt } = req.body || {};
  const completed_at = status === "completed" ? new Date() : null;
  const r = await pool.query(
    `UPDATE boslei_sprints
        SET name = COALESCE($1,name),
            goal = COALESCE($2,goal),
            status = COALESCE($3,status),
            starts_at = COALESCE($4,starts_at),
            ends_at = COALESCE($5,ends_at),
            completed_at = CASE WHEN $6::timestamp IS NOT NULL THEN $6::timestamp ELSE completed_at END
      WHERE id = $7 RETURNING *`,
    [name || null, goal || null, status || null, startsAt || null, endsAt || null, completed_at, s.id]
  );
  res.json({ sprint: r.rows[0] });
});

router.delete("/:id", async (req, res) => {
  const s = await sprintAccess(req.params.id, req.user.id);
  if (!s) return res.status(404).json({ error: "not found" });
  await pool.query(`DELETE FROM boslei_sprints WHERE id = $1`, [s.id]);
  res.json({ success: true });
});

// Add/remove tickets from a sprint (bulk)
router.post("/:id/tickets", async (req, res) => {
  const s = await sprintAccess(req.params.id, req.user.id);
  if (!s) return res.status(404).json({ error: "not found" });
  const { ticketIds } = req.body || {};
  if (!Array.isArray(ticketIds)) return res.status(400).json({ error: "ticketIds required" });
  await pool.query(
    `UPDATE boslei_tickets SET sprint_id = $1
       WHERE project_id = $2 AND id = ANY($3::int[])`,
    [s.id, s.project_id, ticketIds]
  );
  res.json({ success: true });
});

router.delete("/:id/tickets/:ticketId", async (req, res) => {
  const s = await sprintAccess(req.params.id, req.user.id);
  if (!s) return res.status(404).json({ error: "not found" });
  await pool.query(
    `UPDATE boslei_tickets SET sprint_id = NULL WHERE id = $1 AND sprint_id = $2`,
    [req.params.ticketId, s.id]
  );
  res.json({ success: true });
});

module.exports = router;
