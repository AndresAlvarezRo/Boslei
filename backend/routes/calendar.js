const express = require("express");
const { pool } = require("../db");
const { authenticate } = require("../auth");

const router = express.Router();
router.use(authenticate);

// Aggregate view: user's personal events + tickets with due_date + sprint boundaries.
// Scoped by year+month (1..12). Returns everything that overlaps that window.
router.get("/", async (req, res) => {
  const { year, month } = req.query;
  const y = Number(year) || new Date().getFullYear();
  const m = Number(month) || new Date().getMonth() + 1;
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end   = new Date(Date.UTC(y, m,     1));

  const [events, dueTickets, sprints] = await Promise.all([
    pool.query(
      `SELECT e.*, p.name AS project_name, p.color AS project_color
         FROM boslei_calendar_events e
         LEFT JOIN boslei_projects p ON p.id = e.project_id
        WHERE e.user_id = $1
          AND e.starts_at < $3
          AND (COALESCE(e.ends_at, e.starts_at) >= $2)
        ORDER BY e.starts_at ASC`,
      [req.user.id, start, end]
    ),
    pool.query(
      `SELECT t.id, t.ticket_num, t.title, t.priority, t.status, t.due_date,
              p.id AS project_id, p.name AS project_name, p.color AS project_color, p.key AS project_key
         FROM boslei_tickets t
         JOIN boslei_projects p ON p.id = t.project_id
         JOIN boslei_workspaces w ON w.id = p.workspace_id
         LEFT JOIN boslei_workspace_members mm ON mm.workspace_id = w.id AND mm.user_id = $1
        WHERE (w.owner_id = $1 OR mm.user_id = $1)
          AND t.due_date IS NOT NULL
          AND t.due_date >= $2::date
          AND t.due_date <  $3::date`,
      [req.user.id, start, end]
    ),
    pool.query(
      `SELECT s.*, p.name AS project_name, p.color AS project_color, p.key AS project_key
         FROM boslei_sprints s
         JOIN boslei_projects p ON p.id = s.project_id
         JOIN boslei_workspaces w ON w.id = p.workspace_id
         LEFT JOIN boslei_workspace_members mm ON mm.workspace_id = w.id AND mm.user_id = $1
        WHERE (w.owner_id = $1 OR mm.user_id = $1)
          AND s.starts_at IS NOT NULL AND s.ends_at IS NOT NULL
          AND s.starts_at <  $3::date
          AND s.ends_at   >= $2::date`,
      [req.user.id, start, end]
    ),
  ]);
  res.json({ events: events.rows, dueTickets: dueTickets.rows, sprints: sprints.rows });
});

router.post("/", async (req, res) => {
  const { workspaceId, projectId, title, description, color, kind, startsAt, endsAt, allDay, linkedTicket } = req.body || {};
  if (!title || !startsAt) return res.status(400).json({ error: "title and startsAt required" });
  const r = await pool.query(
    `INSERT INTO boslei_calendar_events
       (workspace_id, project_id, user_id, title, description, color, kind, starts_at, ends_at, all_day, linked_ticket)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [workspaceId || null, projectId || null, req.user.id, title, description || null,
     color || "#0ea5e9", kind || "event", startsAt, endsAt || null, !!allDay, linkedTicket || null]
  );
  res.status(201).json({ event: r.rows[0] });
});

router.put("/:id", async (req, res) => {
  const { title, description, color, kind, startsAt, endsAt, allDay } = req.body || {};
  const r = await pool.query(
    `UPDATE boslei_calendar_events
        SET title = COALESCE($1,title),
            description = COALESCE($2,description),
            color = COALESCE($3,color),
            kind = COALESCE($4,kind),
            starts_at = COALESCE($5,starts_at),
            ends_at = COALESCE($6,ends_at),
            all_day = COALESCE($7,all_day)
      WHERE id = $8 AND user_id = $9 RETURNING *`,
    [title || null, description || null, color || null, kind || null, startsAt || null, endsAt || null, typeof allDay === "boolean" ? allDay : null, req.params.id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "not found" });
  res.json({ event: r.rows[0] });
});

router.delete("/:id", async (req, res) => {
  const r = await pool.query(
    `DELETE FROM boslei_calendar_events WHERE id = $1 AND user_id = $2 RETURNING id`,
    [req.params.id, req.user.id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "not found" });
  res.json({ success: true });
});

module.exports = router;
