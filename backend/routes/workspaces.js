const express = require("express");
const { pool } = require("../db");
const { authenticate } = require("../auth");

const router = express.Router();
router.use(authenticate);

function slugify(s) {
  return String(s)
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "ws";
}

// List workspaces the user owns or is a member of
router.get("/", async (req, res) => {
  const r = await pool.query(
    `SELECT w.*,
            (SELECT COUNT(*) FROM boslei_projects p WHERE p.workspace_id = w.id) AS project_count
       FROM boslei_workspaces w
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
      WHERE w.owner_id = $1 OR m.user_id = $1
      ORDER BY w.created_at ASC`,
    [req.user.id]
  );
  res.json({ workspaces: r.rows });
});

router.post("/", async (req, res) => {
  const { name, description, color, icon } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: "name required" });
  const slug = slugify(name);
  try {
    const r = await pool.query(
      `INSERT INTO boslei_workspaces (name, slug, description, color, icon, owner_id)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [name.trim(), slug, description || null, color || "#34d399", icon || "🎯", req.user.id]
    );
    res.status(201).json({ workspace: r.rows[0] });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: "slug duplicated for user" });
    console.error("[boslei] create workspace:", err);
    res.status(500).json({ error: "failed" });
  }
});

router.get("/:id", async (req, res) => {
  const { id } = req.params;
  const r = await pool.query(
    `SELECT w.* FROM boslei_workspaces w
       LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $2
      WHERE w.id = $1 AND (w.owner_id = $2 OR m.user_id = $2)`,
    [id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "not found" });
  res.json({ workspace: r.rows[0] });
});

router.put("/:id", async (req, res) => {
  const { id } = req.params;
  const { name, description, color, icon } = req.body || {};
  const r = await pool.query(
    `UPDATE boslei_workspaces
        SET name = COALESCE($1,name),
            description = COALESCE($2,description),
            color = COALESCE($3,color),
            icon = COALESCE($4,icon)
      WHERE id = $5 AND owner_id = $6
      RETURNING *`,
    [name || null, description || null, color || null, icon || null, id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "not found" });
  res.json({ workspace: r.rows[0] });
});

router.delete("/:id", async (req, res) => {
  const { id } = req.params;
  const r = await pool.query(
    "DELETE FROM boslei_workspaces WHERE id = $1 AND owner_id = $2 RETURNING id",
    [id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "not found" });
  res.json({ success: true });
});

module.exports = router;
