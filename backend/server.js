// Boslei backend — planning & project management
// Shares the HomeLearn Postgres DB + JWT secret with the rest of Centro-Hogar
// so a single account logs you into every app in the portal.

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const { pool } = require("./db");
const { authenticate, signToken, toUserDTO } = require("./auth");

const workspacesRouter   = require("./routes/workspaces");
const projectsRouter     = require("./routes/projects");
const ticketsRouter      = require("./routes/tickets");
const sprintsRouter      = require("./routes/sprints");
const calendarRouter     = require("./routes/calendar");
const templatesRouter    = require("./routes/templates");
const integrationsRouter = require("./routes/integrations");
const statsRouter        = require("./routes/stats");

const PORT = Number(process.env.PORT || 7000);

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));
app.use(
  cors({
    origin: (_origin, cb) => cb(null, true),   // LAN-wide: same pattern as the portal
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use("/api", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

// ── Health ───────────────────────────────────────────────────────
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "OK", service: "boslei", db: "ok", timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ status: "ERR", service: "boslei", db: "down", error: err.message });
  }
});

// ── Auth (shared users) ──────────────────────────────────────────
// Boslei can accept SSO tokens minted by the portal/HomeLearN, but also
// accepts login/register directly so Boslei works standalone too.
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: "email and password are required" });
    const r = await pool.query(
      `SELECT id, username, email, password_hash, user_code, is_admin, profile_pic, biography, created_at
         FROM users WHERE email = $1`,
      [email]
    );
    if (r.rows.length === 0) return res.status(401).json({ error: "Invalid credentials" });
    const user = r.rows[0];
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });
    const token = signToken(user.id);
    res.json({ success: true, token, user: toUserDTO(user) });
  } catch (err) {
    console.error("[boslei] login:", err);
    res.status(500).json({ error: "Login failed" });
  }
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const { username, email, password } = req.body || {};
    if (!username || !email || !password) return res.status(400).json({ error: "All fields required" });
    if (password.length < 6) return res.status(400).json({ error: "Password must be at least 6 characters" });
    const dup = await pool.query("SELECT id FROM users WHERE email = $1 OR username = $2", [email, username]);
    if (dup.rows.length > 0) return res.status(400).json({ error: "User already exists" });
    const hashed = await bcrypt.hash(password, 12);
    const userCode = "USER" + Math.random().toString(36).substring(2, 8).toUpperCase();
    const ins = await pool.query(
      `INSERT INTO users (username, email, password_hash, user_code) VALUES ($1,$2,$3,$4)
       RETURNING id, username, email, user_code, is_admin, profile_pic, biography, created_at`,
      [username, email, hashed, userCode]
    );
    const user = ins.rows[0];
    const token = signToken(user.id);
    res.status(201).json({ success: true, token, user: toUserDTO(user) });
  } catch (err) {
    console.error("[boslei] register:", err);
    res.status(500).json({ error: "Registration failed" });
  }
});

app.get("/api/auth/me", authenticate, (req, res) => {
  res.json({ user: toUserDTO(req.user) });
});

// First-time bootstrap — create a default workspace for a new user.
// The frontend calls this on first login if the user has no workspaces yet.
app.post("/api/bootstrap", authenticate, async (req, res) => {
  try {
    const existing = await pool.query(
      `SELECT id FROM boslei_workspaces WHERE owner_id = $1 LIMIT 1`,
      [req.user.id]
    );
    if (existing.rows.length > 0) return res.json({ workspace: null, created: false });

    const name = `Workspace de ${req.user.username}`;
    const slug = "personal";
    const ws = await pool.query(
      `INSERT INTO boslei_workspaces (name, slug, description, color, icon, owner_id)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [name, slug, "Tu espacio personal en Boslei", "#34d399", "🎯", req.user.id]
    );
    res.status(201).json({ workspace: ws.rows[0], created: true });
  } catch (err) {
    console.error("[boslei] bootstrap:", err);
    res.status(500).json({ error: "bootstrap failed" });
  }
});

// ── Feature routers ──────────────────────────────────────────────
app.use("/api/workspaces",   workspacesRouter);
app.use("/api/projects",     projectsRouter);
app.use("/api/tickets",      ticketsRouter);
app.use("/api/sprints",      sprintsRouter);
app.use("/api/calendar",     calendarRouter);
app.use("/api/templates",    templatesRouter);
app.use("/api/integrations", integrationsRouter);
app.use("/api/stats",        statsRouter);

// ── Catch-all 404 for /api ───────────────────────────────────────
app.use("/api", (_req, res) => res.status(404).json({ error: "not found" }));

// Unhandled errors — keep the container alive
app.use((err, _req, res, _next) => {
  console.error("[boslei] unhandled:", err);
  res.status(500).json({ error: "internal error" });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`[boslei] backend listening on :${PORT}`);
});
