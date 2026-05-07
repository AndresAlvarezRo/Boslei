const express = require("express");
const { pool } = require("../db");
const { authenticate } = require("../auth");

const router = express.Router();
router.use(authenticate);

// Catalog of external providers Boslei can connect to. Shown in the UI.
// Each entry documents what fields the user must fill in `config`.
const PROVIDERS = [
  {
    id: "notion",
    name: "Notion",
    icon: "📓",
    color: "#ffffff",
    description: "Sincronizá bases de datos de Notion como tableros Boslei.",
    fields: [
      { key: "token",        label: "Integration token", type: "password", required: true },
      { key: "databaseId",   label: "Database ID",       type: "text",     required: true },
    ],
    capabilities: ["boards", "tasks", "properties"],
  },
  {
    id: "trello",
    name: "Trello",
    icon: "📋",
    color: "#0079bf",
    description: "Importá tableros Trello completos, incluyendo listas y labels.",
    fields: [
      { key: "apiKey", label: "API key", type: "password", required: true },
      { key: "token",  label: "Token",   type: "password", required: true },
      { key: "boardId", label: "Board ID (opcional)", type: "text" },
    ],
    capabilities: ["boards", "cards", "labels", "checklists"],
  },
  {
    id: "jira",
    name: "Jira",
    icon: "🧩",
    color: "#0052cc",
    description: "Proyectos Jira con issues, sprints y boards.",
    fields: [
      { key: "baseUrl", label: "Base URL (p.ej. https://tu.atlassian.net)", type: "text",     required: true },
      { key: "email",   label: "Email",        type: "email",    required: true },
      { key: "token",   label: "API token",    type: "password", required: true },
      { key: "projectKey", label: "Project key (opcional)", type: "text" },
    ],
    capabilities: ["projects", "issues", "sprints", "epics"],
  },
  {
    id: "monday",
    name: "Monday.com",
    icon: "🗓️",
    color: "#ff3d57",
    description: "Boards de Monday como proyectos Boslei.",
    fields: [
      { key: "token",   label: "API v2 token", type: "password", required: true },
      { key: "boardId", label: "Board ID",     type: "text" },
    ],
    capabilities: ["boards", "items", "groups"],
  },
  {
    id: "github",
    name: "GitHub Projects",
    icon: "🐙",
    color: "#8b949e",
    description: "Projects v2 con issues y PRs vinculados.",
    fields: [
      { key: "token",   label: "Personal Access Token", type: "password", required: true },
      { key: "owner",   label: "Owner/org", type: "text", required: true },
      { key: "repo",    label: "Repo (opcional)", type: "text" },
    ],
    capabilities: ["projects", "issues", "pull-requests"],
  },
  {
    id: "linear",
    name: "Linear",
    icon: "📐",
    color: "#5e6ad2",
    description: "Workspaces Linear: issues, cycles y projects.",
    fields: [
      { key: "token",  label: "API key", type: "password", required: true },
      { key: "teamKey", label: "Team key (opcional)", type: "text" },
    ],
    capabilities: ["issues", "cycles", "projects"],
  },
  {
    id: "asana",
    name: "Asana",
    icon: "🅰️",
    color: "#f06a6a",
    description: "Projects de Asana con tasks y secciones.",
    fields: [
      { key: "token", label: "Personal Access Token", type: "password", required: true },
    ],
    capabilities: ["projects", "tasks", "sections"],
  },
];

router.get("/providers", (_req, res) => {
  res.json({ providers: PROVIDERS });
});

router.get("/", async (req, res) => {
  const r = await pool.query(
    `SELECT id, provider, label, status, last_synced, created_at,
            jsonb_build_object(
              'hasToken', (config ? 'token'),
              'label', label
            ) AS summary
       FROM boslei_integrations
      WHERE user_id = $1
      ORDER BY created_at DESC`,
    [req.user.id]
  );
  res.json({ integrations: r.rows });
});

router.post("/", async (req, res) => {
  const { provider, label, config } = req.body || {};
  if (!provider || !config) return res.status(400).json({ error: "provider and config required" });
  const known = PROVIDERS.find((p) => p.id === provider);
  if (!known) return res.status(400).json({ error: "unknown provider" });
  // Validate required fields exist in the config
  for (const f of known.fields) {
    if (f.required && !config[f.key]) {
      return res.status(400).json({ error: `missing ${f.key}` });
    }
  }
  try {
    const r = await pool.query(
      `INSERT INTO boslei_integrations (user_id, provider, label, config, status)
       VALUES ($1,$2,$3,$4,'connected') RETURNING id, provider, label, status, created_at`,
      [req.user.id, provider, label || known.name, config]
    );
    res.status(201).json({ integration: r.rows[0] });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: "integration with that label exists" });
    console.error("[boslei] integration add:", err);
    res.status(500).json({ error: "failed" });
  }
});

router.post("/:id/sync", async (req, res) => {
  const r = await pool.query(
    `UPDATE boslei_integrations SET last_synced = CURRENT_TIMESTAMP, status = 'connected'
      WHERE id = $1 AND user_id = $2 RETURNING id, last_synced`,
    [req.params.id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "not found" });
  // Stub: real implementation would call the provider API here. We return a
  // "pull summary" so the UI can show meaningful feedback.
  res.json({
    success: true,
    synced: r.rows[0].last_synced,
    pulled: { boards: 0, tickets: 0, labels: 0 },
    note: "Conector registrado. Boslei probará la conexión cuando configures credenciales reales.",
  });
});

router.delete("/:id", async (req, res) => {
  const r = await pool.query(
    `DELETE FROM boslei_integrations WHERE id = $1 AND user_id = $2 RETURNING id`,
    [req.params.id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "not found" });
  res.json({ success: true });
});

module.exports = router;
