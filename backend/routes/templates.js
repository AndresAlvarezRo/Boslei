const express = require("express");
const { pool } = require("../db");
const { authenticate } = require("../auth");

const router = express.Router();
router.use(authenticate);

// List: system templates + templates owned by the user
router.get("/", async (req, res) => {
  const r = await pool.query(
    `SELECT * FROM boslei_templates
      WHERE owner_id IS NULL OR owner_id = $1
      ORDER BY is_official DESC, name ASC`,
    [req.user.id]
  );
  res.json({ templates: r.rows });
});

router.get("/:id", async (req, res) => {
  const r = await pool.query(
    `SELECT * FROM boslei_templates
      WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2)`,
    [req.params.id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "not found" });
  res.json({ template: r.rows[0] });
});

router.post("/", async (req, res) => {
  const { name, description, icon, color, methodology, category, blueprint } = req.body || {};
  if (!name || !blueprint) return res.status(400).json({ error: "name and blueprint required" });
  const r = await pool.query(
    `INSERT INTO boslei_templates (owner_id, name, description, icon, color, methodology, category, blueprint, is_official)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,FALSE) RETURNING *`,
    [req.user.id, name, description || null, icon || "📋", color || "#34d399", methodology || "kanban", category || "custom", blueprint]
  );
  res.status(201).json({ template: r.rows[0] });
});

router.delete("/:id", async (req, res) => {
  const r = await pool.query(
    `DELETE FROM boslei_templates WHERE id = $1 AND owner_id = $2 RETURNING id`,
    [req.params.id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "not found or is official" });
  res.json({ success: true });
});

// "Export" an existing project into a new private template
router.post("/from-project/:projectId", async (req, res) => {
  const { name, description } = req.body || {};
  const projR = await pool.query(
    `SELECT p.* FROM boslei_projects p
       JOIN boslei_workspaces w ON w.id = p.workspace_id
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $2
      WHERE p.id = $1 AND (w.owner_id = $2 OR m.user_id = $2)`,
    [req.params.projectId, req.user.id]
  );
  if (projR.rows.length === 0) return res.status(404).json({ error: "project not found" });
  const project = projR.rows[0];

  const [cols, labels, sprints, tickets] = await Promise.all([
    pool.query(`SELECT name,color,is_done FROM boslei_columns WHERE project_id = $1 ORDER BY position ASC`, [project.id]),
    pool.query(`SELECT name,color FROM boslei_labels WHERE project_id = $1`, [project.id]),
    pool.query(`SELECT name,goal,status FROM boslei_sprints WHERE project_id = $1`, [project.id]),
    pool.query(
      `SELECT t.title,t.type,t.priority,c.name AS column_name,s.name AS sprint_name
         FROM boslei_tickets t
         LEFT JOIN boslei_columns c ON c.id = t.column_id
         LEFT JOIN boslei_sprints s ON s.id = t.sprint_id
        WHERE t.project_id = $1`,
      [project.id]
    ),
  ]);
  const blueprint = {
    columns: cols.rows,
    labels:  labels.rows,
    sprints: sprints.rows.map(s => ({ ...s, starts_at_offset: 0, ends_at_offset: 14 })),
    tickets: tickets.rows.map(t => ({ title: t.title, type: t.type, priority: t.priority, column: t.column_name, sprint: t.sprint_name })),
  };
  const ins = await pool.query(
    `INSERT INTO boslei_templates (owner_id, name, description, icon, color, methodology, category, blueprint)
     VALUES ($1,$2,$3,$4,$5,$6,'custom',$7) RETURNING *`,
    [req.user.id, name || `${project.name} (template)`, description || project.description, project.icon, project.color, project.methodology, blueprint]
  );
  res.status(201).json({ template: ins.rows[0] });
});

module.exports = router;
