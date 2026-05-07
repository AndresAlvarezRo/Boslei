// Project sync orchestrator. Knows how to map a remote provider's data
// (right now: Notion) into Boslei's tables and back. Pull is implemented;
// push creates/updates Notion pages from local-only tickets.

const { pool } = require("../db");
const notion   = require("./notion");

const PROVIDERS_PULL = { notion: notion.pullDatabase };

/**
 * Fetch the project + integration pair, validating ownership and that
 * the project is actually wired to that integration.
 */
async function loadContext(projectId, integrationId, userId) {
  const proj = await pool.query(
    `SELECT p.*, w.owner_id AS workspace_owner
       FROM boslei_projects p
       JOIN boslei_workspaces w ON w.id = p.workspace_id
       LEFT JOIN boslei_workspace_members m
         ON m.workspace_id = w.id AND m.user_id = $2
      WHERE p.id = $1 AND (w.owner_id = $2 OR m.user_id = $2)`,
    [projectId, userId]
  );
  if (!proj.rows[0]) throw new SyncError(404, "project not found");

  const project = proj.rows[0];
  if (project.source === "native") throw new SyncError(400, "native projects cannot be synced");

  const intId = integrationId ?? project.integration_id;
  if (!intId) throw new SyncError(400, "no integration linked to this project");

  const intg = await pool.query(
    `SELECT * FROM boslei_integrations WHERE id = $1 AND user_id = $2`,
    [intId, userId]
  );
  if (!intg.rows[0]) throw new SyncError(404, "integration not found");
  if (intg.rows[0].provider !== project.source) {
    throw new SyncError(400, `integration provider (${intg.rows[0].provider}) does not match project source (${project.source})`);
  }

  return { project, integration: intg.rows[0] };
}

class SyncError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

// ── Pull: provider → Boslei ───────────────────────────────────────

async function pullProject(projectId, integrationId, userId) {
  const { project, integration } = await loadContext(projectId, integrationId, userId);
  const puller = PROVIDERS_PULL[integration.provider];
  if (!puller) throw new SyncError(501, `pull not implemented for ${integration.provider}`);

  const databaseId = project.source_ref || integration.config?.databaseId;
  if (!databaseId) throw new SyncError(400, "project has no source_ref (database id)");

  const remote = await puller(integration.config.token, databaseId);

  const client = await pool.connect();
  let counts = { columns: 0, labels: 0, tickets: { created: 0, updated: 0 } };
  try {
    await client.query("BEGIN");

    // ── Columns: upsert by remote_id, keep is_done flag fresh
    const colByRemote = {};      // remote_id → boslei column id
    let pos = 0;
    for (const c of remote.columns) {
      const r = await client.query(
        `INSERT INTO boslei_columns (project_id, name, color, position, is_done, remote_id)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (project_id, remote_id) WHERE remote_id IS NOT NULL
         DO UPDATE SET name = EXCLUDED.name, color = EXCLUDED.color,
                       is_done = EXCLUDED.is_done, position = EXCLUDED.position
         RETURNING id`,
        [project.id, c.name, c.color, pos++, c.is_done, c.id]
      );
      colByRemote[c.id] = r.rows[0].id;
      counts.columns++;
    }

    // ── Labels: upsert by remote_id
    const labelByRemote = {};
    for (const l of remote.labels) {
      const r = await client.query(
        `INSERT INTO boslei_labels (project_id, name, color, remote_id)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (project_id, remote_id) WHERE remote_id IS NOT NULL
         DO UPDATE SET name = EXCLUDED.name, color = EXCLUDED.color
         RETURNING id`,
        [project.id, l.name, l.color, l.id]
      );
      labelByRemote[l.id] = r.rows[0].id;
      counts.labels++;
    }

    // ── Tickets: upsert by remote_id, allocate ticket_num for new ones
    let nextNum = project.next_ticket_num || 1;
    for (const t of remote.tickets) {
      const colId = t.statusId ? colByRemote[t.statusId] : null;

      const existing = await client.query(
        `SELECT id, ticket_num FROM boslei_tickets WHERE project_id = $1 AND remote_id = $2`,
        [project.id, t.notionPageId]
      );

      let ticketId;
      if (existing.rows[0]) {
        ticketId = existing.rows[0].id;
        await client.query(
          `UPDATE boslei_tickets
              SET title = $1, description = $2, column_id = $3,
                  remote_synced_at = CURRENT_TIMESTAMP
            WHERE id = $4`,
          [t.title, t.description, colId, ticketId]
        );
        counts.tickets.updated++;
      } else {
        const ins = await client.query(
          `INSERT INTO boslei_tickets
             (project_id, ticket_num, title, description, column_id,
              reporter_id, remote_id, remote_synced_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7, CURRENT_TIMESTAMP)
           RETURNING id`,
          [project.id, nextNum++, t.title, t.description, colId, userId, t.notionPageId]
        );
        ticketId = ins.rows[0].id;
        counts.tickets.created++;
      }

      // Replace label set
      await client.query(`DELETE FROM boslei_ticket_labels WHERE ticket_id = $1`, [ticketId]);
      for (const remoteLabelId of t.labelIds) {
        const labelId = labelByRemote[remoteLabelId];
        if (labelId) {
          await client.query(
            `INSERT INTO boslei_ticket_labels (ticket_id, label_id) VALUES ($1,$2)
             ON CONFLICT DO NOTHING`,
            [ticketId, labelId]
          );
        }
      }
    }

    await client.query(
      `UPDATE boslei_projects
          SET next_ticket_num = $1, last_synced_at = CURRENT_TIMESTAMP,
              integration_id = COALESCE(integration_id, $2)
        WHERE id = $3`,
      [nextNum, integration.id, project.id]
    );
    await client.query(
      `UPDATE boslei_integrations
          SET meta = $1, last_synced = CURRENT_TIMESTAMP, status = 'connected'
        WHERE id = $2`,
      [JSON.stringify(remote.schema), integration.id]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return { direction: "pull", remoteName: remote.dbTitle, counts };
}

// ── Push: Boslei → provider ───────────────────────────────────────

async function pushProject(projectId, integrationId, userId) {
  const { project, integration } = await loadContext(projectId, integrationId, userId);
  if (integration.provider !== "notion") {
    throw new SyncError(501, `push not implemented for ${integration.provider}`);
  }
  const databaseId = project.source_ref;
  if (!databaseId) throw new SyncError(400, "project has no source_ref (database id)");

  const schema = integration.meta;
  if (!schema?.titleKey) {
    throw new SyncError(409, "run a pull first so Boslei can detect the database schema");
  }

  // Build a lookup of remote ids for the column/label state
  const cols = await pool.query(
    `SELECT id, name, remote_id FROM boslei_columns WHERE project_id = $1`,
    [project.id]
  );
  const colRemoteByLocal = Object.fromEntries(cols.rows.map(c => [c.id, c.remote_id]));

  const labelRows = await pool.query(
    `SELECT id, remote_id FROM boslei_labels WHERE project_id = $1`,
    [project.id]
  );
  const labelRemoteByLocal = Object.fromEntries(labelRows.rows.map(l => [l.id, l.remote_id]));

  const tickets = await pool.query(
    `SELECT t.id, t.title, t.description, t.column_id, t.remote_id,
            COALESCE(json_agg(tl.label_id) FILTER (WHERE tl.label_id IS NOT NULL), '[]'::json) AS local_labels
       FROM boslei_tickets t
       LEFT JOIN boslei_ticket_labels tl ON tl.ticket_id = t.id
      WHERE t.project_id = $1
      GROUP BY t.id`,
    [project.id]
  );

  let pushed = { created: 0, updated: 0, skipped: 0 };
  for (const t of tickets.rows) {
    const labelOptionIds = (t.local_labels || [])
      .map(id => labelRemoteByLocal[id])
      .filter(Boolean);
    const statusOptionId = t.column_id ? colRemoteByLocal[t.column_id] : null;

    const payload = {
      title:           t.title,
      description:     t.description,
      statusOptionId,
      labelOptionIds,
    };

    try {
      if (t.remote_id) {
        await notion.updatePage(integration.config.token, t.remote_id, payload, schema);
        pushed.updated++;
      } else {
        const page = await notion.createPage(integration.config.token, databaseId, payload, schema);
        await pool.query(
          `UPDATE boslei_tickets SET remote_id = $1, remote_synced_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [page.id, t.id]
        );
        pushed.created++;
      }
    } catch (err) {
      console.error(`[boslei] push ticket ${t.id} failed:`, err.message);
      pushed.skipped++;
    }
  }

  await pool.query(
    `UPDATE boslei_projects SET last_synced_at = CURRENT_TIMESTAMP WHERE id = $1`,
    [project.id]
  );

  return { direction: "push", counts: { tickets: pushed } };
}

async function syncProject({ projectId, integrationId, userId, direction = "pull" }) {
  if (direction === "pull") return await pullProject(projectId, integrationId, userId);
  if (direction === "push") return await pushProject(projectId, integrationId, userId);
  if (direction === "both") {
    const pull = await pullProject(projectId, integrationId, userId);
    const push = await pushProject(projectId, integrationId, userId);
    return { direction: "both", pull, push };
  }
  throw new SyncError(400, `unknown direction: ${direction}`);
}

module.exports = { syncProject, SyncError };
