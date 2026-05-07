const express = require("express");
const { pool } = require("../db");
const { authenticate } = require("../auth");

const router = express.Router();
router.use(authenticate);

// Dashboard summary: counts + my tickets + today + upcoming + recent activity.
router.get("/overview", async (req, res) => {
  const uid = req.user.id;

  const [counts, myTickets, dueSoon, recent, integrations] = await Promise.all([
    pool.query(
      `SELECT
         (SELECT COUNT(*) FROM boslei_workspaces w
            LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
           WHERE w.owner_id = $1 OR m.user_id = $1) AS workspaces,
         (SELECT COUNT(*) FROM boslei_projects p
            JOIN boslei_workspaces w ON w.id = p.workspace_id
            LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
           WHERE w.owner_id = $1 OR m.user_id = $1) AS projects,
         (SELECT COUNT(*) FROM boslei_tickets t
            JOIN boslei_projects p ON p.id = t.project_id
            JOIN boslei_workspaces w ON w.id = p.workspace_id
            LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
           WHERE w.owner_id = $1 OR m.user_id = $1) AS tickets,
         (SELECT COUNT(*) FROM boslei_tickets t
            JOIN boslei_columns c ON c.id = t.column_id
            JOIN boslei_projects p ON p.id = t.project_id
            JOIN boslei_workspaces w ON w.id = p.workspace_id
            LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
           WHERE (w.owner_id = $1 OR m.user_id = $1) AND c.is_done = TRUE) AS done_tickets,
         (SELECT COUNT(*) FROM boslei_sprints s
            JOIN boslei_projects p ON p.id = s.project_id
            JOIN boslei_workspaces w ON w.id = p.workspace_id
            LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
           WHERE (w.owner_id = $1 OR m.user_id = $1) AND s.status = 'active') AS active_sprints`,
      [uid]
    ),
    pool.query(
      `SELECT t.id, t.ticket_num, t.title, t.priority, t.due_date,
              p.key AS project_key, p.name AS project_name, p.color AS project_color,
              c.name AS column_name, c.is_done AS column_done
         FROM boslei_tickets t
         JOIN boslei_projects p ON p.id = t.project_id
         LEFT JOIN boslei_columns c ON c.id = t.column_id
         JOIN boslei_workspaces w ON w.id = p.workspace_id
         LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
        WHERE (w.owner_id = $1 OR m.user_id = $1)
          AND t.assignee_id = $1
          AND (c.is_done = FALSE OR c.is_done IS NULL)
        ORDER BY t.due_date ASC NULLS LAST, t.priority DESC
        LIMIT 10`,
      [uid]
    ),
    pool.query(
      `SELECT t.id, t.ticket_num, t.title, t.priority, t.due_date,
              p.key AS project_key, p.name AS project_name, p.color AS project_color
         FROM boslei_tickets t
         JOIN boslei_projects p ON p.id = t.project_id
         JOIN boslei_workspaces w ON w.id = p.workspace_id
         LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
        WHERE (w.owner_id = $1 OR m.user_id = $1)
          AND t.due_date IS NOT NULL
          AND t.due_date <= CURRENT_DATE + INTERVAL '7 day'
          AND t.due_date >= CURRENT_DATE
        ORDER BY t.due_date ASC
        LIMIT 8`,
      [uid]
    ),
    pool.query(
      `SELECT a.id, a.verb, a.meta, a.created_at,
              u.username AS actor,
              p.name AS project_name, p.key AS project_key, p.color AS project_color,
              t.title AS ticket_title, t.ticket_num
         FROM boslei_activity a
         LEFT JOIN users u ON u.id = a.actor_id
         LEFT JOIN boslei_projects p ON p.id = a.project_id
         LEFT JOIN boslei_tickets t  ON t.id = a.ticket_id
         LEFT JOIN boslei_workspaces w ON w.id = p.workspace_id
         LEFT JOIN boslei_workspace_members m ON m.workspace_id = w.id AND m.user_id = $1
        WHERE (w.owner_id = $1 OR m.user_id = $1)
        ORDER BY a.created_at DESC
        LIMIT 12`,
      [uid]
    ),
    pool.query(`SELECT COUNT(*) AS c FROM boslei_integrations WHERE user_id = $1`, [uid]),
  ]);

  res.json({
    counts: { ...counts.rows[0], integrations: Number(integrations.rows[0].c) },
    myTickets: myTickets.rows,
    dueSoon: dueSoon.rows,
    activity: recent.rows,
  });
});

module.exports = router;
