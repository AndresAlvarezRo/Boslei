-- ══════════════════════════════════════════════════════════════════
--  BOSLEI  —  Planning & Project Management schema
--  Lives in the shared `homelearn` Postgres DB so Boslei can reuse the
--  `users` table for SSO with Centro-Hogar, Agatha and HomeLearN.
--  All Boslei tables are prefixed `boslei_` to avoid name collisions.
-- ══════════════════════════════════════════════════════════════════

-- Clean restart for dev — every table is prefixed, safe to drop.
DROP TABLE IF EXISTS boslei_activity          CASCADE;
DROP TABLE IF EXISTS boslei_attachments       CASCADE;
DROP TABLE IF EXISTS boslei_comments          CASCADE;
DROP TABLE IF EXISTS boslei_ticket_labels     CASCADE;
DROP TABLE IF EXISTS boslei_tickets           CASCADE;
DROP TABLE IF EXISTS boslei_sprints           CASCADE;
DROP TABLE IF EXISTS boslei_labels            CASCADE;
DROP TABLE IF EXISTS boslei_columns           CASCADE;
DROP TABLE IF EXISTS boslei_calendar_events   CASCADE;
DROP TABLE IF EXISTS boslei_integrations      CASCADE;
DROP TABLE IF EXISTS boslei_templates         CASCADE;
DROP TABLE IF EXISTS boslei_project_members   CASCADE;
DROP TABLE IF EXISTS boslei_projects          CASCADE;
DROP TABLE IF EXISTS boslei_workspace_members CASCADE;
DROP TABLE IF EXISTS boslei_workspaces        CASCADE;

-- ── Workspaces ───────────────────────────────────────────────────
CREATE TABLE boslei_workspaces (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  slug          VARCHAR(60)  NOT NULL,
  description   TEXT,
  color         VARCHAR(16)  DEFAULT '#34d399',
  icon          VARCHAR(8)   DEFAULT '🎯',
  owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(owner_id, slug)
);
CREATE INDEX idx_boslei_workspaces_owner ON boslei_workspaces(owner_id);

CREATE TABLE boslei_workspace_members (
  id            SERIAL PRIMARY KEY,
  workspace_id  INTEGER NOT NULL REFERENCES boslei_workspaces(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role          VARCHAR(20) DEFAULT 'member',   -- owner | admin | member | guest
  joined_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id, user_id)
);

-- ── Projects ─────────────────────────────────────────────────────
-- `source` controls where the project's data lives:
--    native  → stored entirely in this DB (full CRUD, boards, sprints…)
--    notion | trello | jira | monday  → data is pulled from the
--           external provider via the `boslei_integrations` row
CREATE TABLE boslei_projects (
  id              SERIAL PRIMARY KEY,
  workspace_id    INTEGER NOT NULL REFERENCES boslei_workspaces(id) ON DELETE CASCADE,
  name            VARCHAR(120) NOT NULL,
  key             VARCHAR(12)  NOT NULL,       -- short key like "WEB", "MKT"
  description     TEXT,
  color           VARCHAR(16)  DEFAULT '#34d399',
  icon            VARCHAR(8)   DEFAULT '📦',
  source          VARCHAR(20)  DEFAULT 'native', -- native|notion|trello|jira|monday
  source_ref      VARCHAR(255),                  -- remote ID (board/project URL/slug)
  integration_id  INTEGER,                       -- FK added after boslei_integrations is defined (see ALTER below)
  methodology     VARCHAR(20)  DEFAULT 'kanban', -- kanban|scrum|timeline|none
  status          VARCHAR(20)  DEFAULT 'active', -- active|archived|paused
  created_by      INTEGER NOT NULL REFERENCES users(id),
  next_ticket_num INTEGER DEFAULT 1,
  last_synced_at  TIMESTAMP,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id, key)
);
CREATE INDEX idx_boslei_projects_ws ON boslei_projects(workspace_id);

CREATE TABLE boslei_project_members (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES boslei_projects(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        VARCHAR(20) DEFAULT 'member',
  joined_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, user_id)
);

-- ── Columns (board lanes) ────────────────────────────────────────
CREATE TABLE boslei_columns (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES boslei_projects(id) ON DELETE CASCADE,
  name        VARCHAR(60) NOT NULL,
  color       VARCHAR(16) DEFAULT '#64748b',
  position    INTEGER NOT NULL DEFAULT 0,
  is_done     BOOLEAN DEFAULT FALSE,
  remote_id   VARCHAR(80),                       -- e.g. Notion status option id
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_boslei_columns_project ON boslei_columns(project_id, position);
CREATE UNIQUE INDEX uq_boslei_columns_remote
  ON boslei_columns(project_id, remote_id) WHERE remote_id IS NOT NULL;

-- ── Labels ───────────────────────────────────────────────────────
CREATE TABLE boslei_labels (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES boslei_projects(id) ON DELETE CASCADE,
  name        VARCHAR(40) NOT NULL,
  color       VARCHAR(16) DEFAULT '#64748b',
  remote_id   VARCHAR(80),                       -- e.g. Notion multi_select option id
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, name)
);
CREATE UNIQUE INDEX uq_boslei_labels_remote
  ON boslei_labels(project_id, remote_id) WHERE remote_id IS NOT NULL;

-- ── Sprints / Cycles ─────────────────────────────────────────────
CREATE TABLE boslei_sprints (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES boslei_projects(id) ON DELETE CASCADE,
  name        VARCHAR(120) NOT NULL,
  goal        TEXT,
  status      VARCHAR(20) DEFAULT 'planned', -- planned|active|completed
  starts_at   DATE,
  ends_at     DATE,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP
);
CREATE INDEX idx_boslei_sprints_project ON boslei_sprints(project_id, status);

-- ── Tickets / Tasks / Issues ─────────────────────────────────────
CREATE TABLE boslei_tickets (
  id            SERIAL PRIMARY KEY,
  project_id    INTEGER NOT NULL REFERENCES boslei_projects(id) ON DELETE CASCADE,
  ticket_num    INTEGER NOT NULL,             -- per-project sequential number
  title         VARCHAR(240) NOT NULL,
  description   TEXT,
  type          VARCHAR(20) DEFAULT 'task',   -- task|bug|story|epic|subtask
  status        VARCHAR(20) DEFAULT 'todo',
  priority      VARCHAR(10) DEFAULT 'medium', -- low|medium|high|urgent
  column_id     INTEGER REFERENCES boslei_columns(id) ON DELETE SET NULL,
  sprint_id     INTEGER REFERENCES boslei_sprints(id) ON DELETE SET NULL,
  parent_id     INTEGER REFERENCES boslei_tickets(id) ON DELETE SET NULL,
  assignee_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reporter_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  estimate      NUMERIC(6,2),                 -- story points / hours
  progress      INTEGER DEFAULT 0,            -- 0..100
  position      INTEGER DEFAULT 0,
  due_date      DATE,
  started_at    TIMESTAMP,
  completed_at  TIMESTAMP,
  remote_id     VARCHAR(80),                     -- e.g. Notion page id, Trello card id
  remote_synced_at TIMESTAMP,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, ticket_num)
);
CREATE INDEX idx_boslei_tickets_project  ON boslei_tickets(project_id);
CREATE INDEX idx_boslei_tickets_sprint   ON boslei_tickets(sprint_id);
CREATE INDEX idx_boslei_tickets_assignee ON boslei_tickets(assignee_id);
CREATE INDEX idx_boslei_tickets_column   ON boslei_tickets(column_id, position);
CREATE UNIQUE INDEX uq_boslei_tickets_remote
  ON boslei_tickets(project_id, remote_id) WHERE remote_id IS NOT NULL;

CREATE TABLE boslei_ticket_labels (
  ticket_id  INTEGER NOT NULL REFERENCES boslei_tickets(id) ON DELETE CASCADE,
  label_id   INTEGER NOT NULL REFERENCES boslei_labels(id)  ON DELETE CASCADE,
  PRIMARY KEY (ticket_id, label_id)
);

-- ── Comments & activity & attachments ────────────────────────────
CREATE TABLE boslei_comments (
  id         SERIAL PRIMARY KEY,
  ticket_id  INTEGER NOT NULL REFERENCES boslei_tickets(id) ON DELETE CASCADE,
  author_id  INTEGER NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_boslei_comments_ticket ON boslei_comments(ticket_id, created_at);

CREATE TABLE boslei_attachments (
  id         SERIAL PRIMARY KEY,
  ticket_id  INTEGER NOT NULL REFERENCES boslei_tickets(id) ON DELETE CASCADE,
  uploader_id INTEGER NOT NULL REFERENCES users(id),
  file_name  VARCHAR(255) NOT NULL,
  file_url   VARCHAR(512) NOT NULL,
  mime       VARCHAR(80),
  size_bytes INTEGER,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE boslei_activity (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER REFERENCES boslei_projects(id) ON DELETE CASCADE,
  ticket_id   INTEGER REFERENCES boslei_tickets(id)  ON DELETE CASCADE,
  actor_id    INTEGER REFERENCES users(id),
  verb        VARCHAR(40) NOT NULL,           -- created|moved|assigned|commented|…
  meta        JSONB,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_boslei_activity_project ON boslei_activity(project_id, created_at DESC);

-- ── Calendar ─────────────────────────────────────────────────────
CREATE TABLE boslei_calendar_events (
  id            SERIAL PRIMARY KEY,
  workspace_id  INTEGER REFERENCES boslei_workspaces(id) ON DELETE CASCADE,
  project_id    INTEGER REFERENCES boslei_projects(id)   ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  title         VARCHAR(240) NOT NULL,
  description   TEXT,
  color         VARCHAR(16) DEFAULT '#0ea5e9',
  kind          VARCHAR(20) DEFAULT 'event',   -- event|deadline|milestone|sprint
  starts_at     TIMESTAMP NOT NULL,
  ends_at       TIMESTAMP,
  all_day       BOOLEAN DEFAULT FALSE,
  linked_ticket INTEGER REFERENCES boslei_tickets(id) ON DELETE SET NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_boslei_cal_user  ON boslei_calendar_events(user_id, starts_at);
CREATE INDEX idx_boslei_cal_ws    ON boslei_calendar_events(workspace_id, starts_at);

-- ── Templates ────────────────────────────────────────────────────
-- A template is a JSON blueprint: columns + labels + seed tickets + sprints.
-- System templates have owner_id = NULL; user ones are per user.
CREATE TABLE boslei_templates (
  id           SERIAL PRIMARY KEY,
  owner_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name         VARCHAR(120) NOT NULL,
  description  TEXT,
  icon         VARCHAR(8)   DEFAULT '📋',
  color        VARCHAR(16)  DEFAULT '#34d399',
  methodology  VARCHAR(20)  DEFAULT 'kanban',
  category     VARCHAR(40)  DEFAULT 'general',
  is_official  BOOLEAN DEFAULT FALSE,
  blueprint    JSONB NOT NULL,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ── Integrations (per-user connectors) ───────────────────────────
CREATE TABLE boslei_integrations (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      VARCHAR(30) NOT NULL,         -- notion|trello|jira|monday|github|linear|asana
  label         VARCHAR(80),                  -- free-form nickname
  config        JSONB NOT NULL,               -- {token,workspace,baseUrl,…}
  meta          JSONB,                        -- detected schema (titleKey, statusKey, labelsKey, …)
  last_synced   TIMESTAMP,
  status        VARCHAR(20) DEFAULT 'connected',
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, provider, label)
);

-- Wire up the deferred FK from projects.integration_id (declared above)
ALTER TABLE boslei_projects
  ADD CONSTRAINT fk_boslei_projects_integration
  FOREIGN KEY (integration_id) REFERENCES boslei_integrations(id) ON DELETE SET NULL;

-- ── Update timestamps trigger ────────────────────────────────────
CREATE OR REPLACE FUNCTION boslei_touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_boslei_workspaces_uat
  BEFORE UPDATE ON boslei_workspaces
  FOR EACH ROW EXECUTE FUNCTION boslei_touch_updated_at();
CREATE TRIGGER trg_boslei_projects_uat
  BEFORE UPDATE ON boslei_projects
  FOR EACH ROW EXECUTE FUNCTION boslei_touch_updated_at();
CREATE TRIGGER trg_boslei_tickets_uat
  BEFORE UPDATE ON boslei_tickets
  FOR EACH ROW EXECUTE FUNCTION boslei_touch_updated_at();
CREATE TRIGGER trg_boslei_comments_uat
  BEFORE UPDATE ON boslei_comments
  FOR EACH ROW EXECUTE FUNCTION boslei_touch_updated_at();
