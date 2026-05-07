// Notion connector — minimal wrapper around the Notion REST API plus
// helpers to translate a Notion database into Boslei's ticket model.
// Uses Node 20's built-in fetch.

const NOTION_API     = "https://api.notion.com/v1";
const NOTION_VERSION = "2022-06-28";

// Notion's named colors → hex Boslei stores. Defaults to slate.
const COLOR_MAP = {
  default: "#64748b", gray: "#64748b", brown: "#a16207", orange: "#f97316",
  yellow: "#eab308",  green: "#22c55e", blue: "#3b82f6",  purple: "#a855f7",
  pink:   "#ec4899",  red: "#ef4444",
};
const colorOf = (name) => COLOR_MAP[name] || COLOR_MAP.default;

class NotionError extends Error {
  constructor(status, body) {
    super(`Notion API ${status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
    this.status = status;
    this.body   = body;
  }
}

async function notionFetch(token, path, opts = {}) {
  const res = await fetch(`${NOTION_API}${path}`, {
    method: opts.method || "GET",
    headers: {
      Authorization:    `Bearer ${token}`,
      "Notion-Version": NOTION_VERSION,
      "Content-Type":   "application/json",
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let payload;
  try   { payload = await res.json(); }
  catch { payload = await res.text(); }
  if (!res.ok) throw new NotionError(res.status, payload);
  return payload;
}

// ── Schema helpers ────────────────────────────────────────────────

/**
 * Inspect a Notion database and pick which property maps to title,
 * status, labels and description. Returns the names so we can reuse
 * them on subsequent syncs without re-detecting.
 */
function detectSchema(database) {
  const props = database.properties || {};
  let titleKey = null, statusKey = null, labelsKey = null, descKey = null;
  for (const [name, def] of Object.entries(props)) {
    if (def.type === "title" && !titleKey) titleKey = name;
    else if (!statusKey && (def.type === "status" || def.type === "select")) statusKey = name;
    else if (!labelsKey && def.type === "multi_select") labelsKey = name;
    else if (!descKey   && def.type === "rich_text")    descKey   = name;
  }
  return { titleKey, statusKey, labelsKey, descKey };
}

/** Read the available status/select options from the DB definition. */
function statusOptions(database, statusKey) {
  if (!statusKey) return [];
  const def = database.properties[statusKey];
  if (!def) return [];
  const opts = (def.status?.options) || (def.select?.options) || [];
  // Notion 'status' also has groups — done/in_progress/to_do — used to mark "is_done".
  const doneIds = new Set();
  if (def.status?.groups) {
    for (const g of def.status.groups) {
      if (g.name === "Complete") g.option_ids.forEach(id => doneIds.add(id));
    }
  }
  return opts.map(o => ({
    id:    o.id,
    name:  o.name,
    color: colorOf(o.color),
    is_done: doneIds.has(o.id) || /done|complete|listo|hecho|finalizado/i.test(o.name),
  }));
}

function labelOptions(database, labelsKey) {
  if (!labelsKey) return [];
  const def = database.properties[labelsKey];
  return (def?.multi_select?.options || []).map(o => ({
    id: o.id, name: o.name, color: colorOf(o.color),
  }));
}

// ── Page helpers ──────────────────────────────────────────────────

const richTextToPlain = (arr) => (arr || []).map(t => t.plain_text || "").join("");

function extractPage(page, schema) {
  const p = page.properties || {};
  const title = p[schema.titleKey] ? richTextToPlain(p[schema.titleKey].title) : "";
  const desc  = schema.descKey && p[schema.descKey] ? richTextToPlain(p[schema.descKey].rich_text) : null;
  const statusProp = schema.statusKey ? p[schema.statusKey] : null;
  const statusOpt  = statusProp ? (statusProp.status || statusProp.select) : null;
  const labelsArr  = schema.labelsKey ? (p[schema.labelsKey]?.multi_select || []) : [];
  return {
    notionPageId: page.id,
    title:        title || "(sin título)",
    description:  desc,
    statusId:     statusOpt?.id || null,
    statusName:   statusOpt?.name || null,
    labelIds:     labelsArr.map(o => o.id),
    archived:     !!page.archived,
    lastEdited:   page.last_edited_time,
  };
}

// ── Main API ──────────────────────────────────────────────────────

async function fetchDatabase(token, databaseId) {
  return notionFetch(token, `/databases/${databaseId}`);
}

async function queryAllPages(token, databaseId) {
  const all = [];
  let cursor = undefined;
  do {
    const body = { page_size: 100 };
    if (cursor) body.start_cursor = cursor;
    const res = await notionFetch(token, `/databases/${databaseId}/query`, { method: "POST", body });
    all.push(...(res.results || []));
    cursor = res.has_more ? res.next_cursor : null;
  } while (cursor);
  return all;
}

/**
 * Pull a Notion database and return Boslei-shaped data:
 *   { schema, columns:[{remote_id,name,color,is_done}],
 *             labels:[{remote_id,name,color}],
 *             tickets:[…extractPage shape] }
 */
async function pullDatabase(token, databaseId) {
  const database = await fetchDatabase(token, databaseId);
  const schema   = detectSchema(database);
  if (!schema.titleKey) throw new Error("Notion database has no title property — cannot sync.");
  const columns  = statusOptions(database, schema.statusKey);
  const labels   = labelOptions(database, schema.labelsKey);
  const pages    = await queryAllPages(token, databaseId);
  const tickets  = pages.filter(p => !p.archived).map(p => extractPage(p, schema));
  return { schema, columns, labels, tickets, dbTitle: richTextToPlain(database.title) };
}

/**
 * Build a properties payload for create/update. Maps a Boslei ticket
 * back to Notion property values using the previously-detected schema.
 *   ticket = { title, description, statusOptionId, labelOptionIds }
 */
function ticketToNotionProperties(ticket, schema) {
  const props = {};
  if (schema.titleKey) {
    props[schema.titleKey] = { title: [{ text: { content: ticket.title || "" } }] };
  }
  if (schema.descKey && ticket.description != null) {
    props[schema.descKey] = { rich_text: [{ text: { content: ticket.description } }] };
  }
  if (schema.statusKey && ticket.statusOptionId) {
    // Notion accepts {id} for both status and select properties.
    props[schema.statusKey] = ticket.statusOptionName
      ? // We may not know whether it's status or select, so include both — Notion ignores the wrong one.
        { status: { id: ticket.statusOptionId }, select: { id: ticket.statusOptionId } }
      : { select: { id: ticket.statusOptionId } };
  }
  if (schema.labelsKey && Array.isArray(ticket.labelOptionIds)) {
    props[schema.labelsKey] = {
      multi_select: ticket.labelOptionIds.map(id => ({ id })),
    };
  }
  return props;
}

async function createPage(token, databaseId, ticket, schema) {
  return notionFetch(token, `/pages`, {
    method: "POST",
    body: {
      parent: { database_id: databaseId },
      properties: ticketToNotionProperties(ticket, schema),
    },
  });
}

async function updatePage(token, pageId, ticket, schema) {
  return notionFetch(token, `/pages/${pageId}`, {
    method: "PATCH",
    body: { properties: ticketToNotionProperties(ticket, schema) },
  });
}

module.exports = {
  NotionError,
  pullDatabase,
  fetchDatabase,
  detectSchema,
  createPage,
  updatePage,
  colorOf,
};
