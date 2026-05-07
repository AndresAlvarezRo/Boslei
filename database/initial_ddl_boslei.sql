-- ══════════════════════════════════════════════════════════════════
--  BOSLEI — initial DDL (schema + seed templates)
--  Idempotent: safe to re-run. All tables prefixed `boslei_` to coexist
--  with sibling apps in the shared centro_hogar / homelearn DB.
--  The `users` table is owned by Centro-Service and must exist before
--  this script runs.
-- ══════════════════════════════════════════════════════════════════

-- ── Workspaces ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS boslei_workspaces (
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
CREATE INDEX IF NOT EXISTS idx_boslei_workspaces_owner ON boslei_workspaces(owner_id);

CREATE TABLE IF NOT EXISTS boslei_workspace_members (
  id            SERIAL PRIMARY KEY,
  workspace_id  INTEGER NOT NULL REFERENCES boslei_workspaces(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role          VARCHAR(20) DEFAULT 'member',
  joined_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id, user_id)
);

-- ── Projects ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS boslei_projects (
  id              SERIAL PRIMARY KEY,
  workspace_id    INTEGER NOT NULL REFERENCES boslei_workspaces(id) ON DELETE CASCADE,
  name            VARCHAR(120) NOT NULL,
  key             VARCHAR(12)  NOT NULL,
  description     TEXT,
  color           VARCHAR(16)  DEFAULT '#34d399',
  icon            VARCHAR(8)   DEFAULT '📦',
  source          VARCHAR(20)  DEFAULT 'native',
  source_ref      VARCHAR(255),
  integration_id  INTEGER,
  methodology     VARCHAR(20)  DEFAULT 'kanban',
  status          VARCHAR(20)  DEFAULT 'active',
  created_by      INTEGER NOT NULL REFERENCES users(id),
  next_ticket_num INTEGER DEFAULT 1,
  last_synced_at  TIMESTAMP,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id, key)
);
CREATE INDEX IF NOT EXISTS idx_boslei_projects_ws ON boslei_projects(workspace_id);

CREATE TABLE IF NOT EXISTS boslei_project_members (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES boslei_projects(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        VARCHAR(20) DEFAULT 'member',
  joined_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, user_id)
);

-- ── Columns (board lanes) ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS boslei_columns (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES boslei_projects(id) ON DELETE CASCADE,
  name        VARCHAR(60) NOT NULL,
  color       VARCHAR(16) DEFAULT '#64748b',
  position    INTEGER NOT NULL DEFAULT 0,
  is_done     BOOLEAN DEFAULT FALSE,
  remote_id   VARCHAR(80),
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_boslei_columns_project ON boslei_columns(project_id, position);
CREATE UNIQUE INDEX IF NOT EXISTS uq_boslei_columns_remote
  ON boslei_columns(project_id, remote_id) WHERE remote_id IS NOT NULL;

-- ── Labels ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS boslei_labels (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES boslei_projects(id) ON DELETE CASCADE,
  name        VARCHAR(40) NOT NULL,
  color       VARCHAR(16) DEFAULT '#64748b',
  remote_id   VARCHAR(80),
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, name)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_boslei_labels_remote
  ON boslei_labels(project_id, remote_id) WHERE remote_id IS NOT NULL;

-- ── Sprints / Cycles ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS boslei_sprints (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES boslei_projects(id) ON DELETE CASCADE,
  name        VARCHAR(120) NOT NULL,
  goal        TEXT,
  status      VARCHAR(20) DEFAULT 'planned',
  starts_at   DATE,
  ends_at     DATE,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_boslei_sprints_project ON boslei_sprints(project_id, status);

-- ── Tickets / Tasks / Issues ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS boslei_tickets (
  id            SERIAL PRIMARY KEY,
  project_id    INTEGER NOT NULL REFERENCES boslei_projects(id) ON DELETE CASCADE,
  ticket_num    INTEGER NOT NULL,
  title         VARCHAR(240) NOT NULL,
  description   TEXT,
  type          VARCHAR(20) DEFAULT 'task',
  status        VARCHAR(20) DEFAULT 'todo',
  priority      VARCHAR(10) DEFAULT 'medium',
  column_id     INTEGER REFERENCES boslei_columns(id) ON DELETE SET NULL,
  sprint_id     INTEGER REFERENCES boslei_sprints(id) ON DELETE SET NULL,
  parent_id     INTEGER REFERENCES boslei_tickets(id) ON DELETE SET NULL,
  assignee_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reporter_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  estimate      NUMERIC(6,2),
  progress      INTEGER DEFAULT 0,
  position      INTEGER DEFAULT 0,
  due_date      DATE,
  started_at    TIMESTAMP,
  completed_at  TIMESTAMP,
  remote_id     VARCHAR(80),
  remote_synced_at TIMESTAMP,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, ticket_num)
);
CREATE INDEX IF NOT EXISTS idx_boslei_tickets_project  ON boslei_tickets(project_id);
CREATE INDEX IF NOT EXISTS idx_boslei_tickets_sprint   ON boslei_tickets(sprint_id);
CREATE INDEX IF NOT EXISTS idx_boslei_tickets_assignee ON boslei_tickets(assignee_id);
CREATE INDEX IF NOT EXISTS idx_boslei_tickets_column   ON boslei_tickets(column_id, position);
CREATE UNIQUE INDEX IF NOT EXISTS uq_boslei_tickets_remote
  ON boslei_tickets(project_id, remote_id) WHERE remote_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS boslei_ticket_labels (
  ticket_id  INTEGER NOT NULL REFERENCES boslei_tickets(id) ON DELETE CASCADE,
  label_id   INTEGER NOT NULL REFERENCES boslei_labels(id)  ON DELETE CASCADE,
  PRIMARY KEY (ticket_id, label_id)
);

-- ── Comments & activity & attachments ────────────────────────────
CREATE TABLE IF NOT EXISTS boslei_comments (
  id         SERIAL PRIMARY KEY,
  ticket_id  INTEGER NOT NULL REFERENCES boslei_tickets(id) ON DELETE CASCADE,
  author_id  INTEGER NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_boslei_comments_ticket ON boslei_comments(ticket_id, created_at);

CREATE TABLE IF NOT EXISTS boslei_attachments (
  id         SERIAL PRIMARY KEY,
  ticket_id  INTEGER NOT NULL REFERENCES boslei_tickets(id) ON DELETE CASCADE,
  uploader_id INTEGER NOT NULL REFERENCES users(id),
  file_name  VARCHAR(255) NOT NULL,
  file_url   VARCHAR(512) NOT NULL,
  mime       VARCHAR(80),
  size_bytes INTEGER,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS boslei_activity (
  id          SERIAL PRIMARY KEY,
  project_id  INTEGER REFERENCES boslei_projects(id) ON DELETE CASCADE,
  ticket_id   INTEGER REFERENCES boslei_tickets(id)  ON DELETE CASCADE,
  actor_id    INTEGER REFERENCES users(id),
  verb        VARCHAR(40) NOT NULL,
  meta        JSONB,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_boslei_activity_project ON boslei_activity(project_id, created_at DESC);

-- ── Calendar ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS boslei_calendar_events (
  id            SERIAL PRIMARY KEY,
  workspace_id  INTEGER REFERENCES boslei_workspaces(id) ON DELETE CASCADE,
  project_id    INTEGER REFERENCES boslei_projects(id)   ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  title         VARCHAR(240) NOT NULL,
  description   TEXT,
  color         VARCHAR(16) DEFAULT '#0ea5e9',
  kind          VARCHAR(20) DEFAULT 'event',
  starts_at     TIMESTAMP NOT NULL,
  ends_at       TIMESTAMP,
  all_day       BOOLEAN DEFAULT FALSE,
  linked_ticket INTEGER REFERENCES boslei_tickets(id) ON DELETE SET NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_boslei_cal_user  ON boslei_calendar_events(user_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_boslei_cal_ws    ON boslei_calendar_events(workspace_id, starts_at);

-- ── Templates ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS boslei_templates (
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

-- Unique name for system (official) templates so we can ON CONFLICT-skip seeds.
CREATE UNIQUE INDEX IF NOT EXISTS uq_boslei_templates_official_name
  ON boslei_templates(name) WHERE owner_id IS NULL AND is_official = TRUE;

-- ── Integrations (per-user connectors) ───────────────────────────
CREATE TABLE IF NOT EXISTS boslei_integrations (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      VARCHAR(30) NOT NULL,
  label         VARCHAR(80),
  config        JSONB NOT NULL,
  meta          JSONB,
  last_synced   TIMESTAMP,
  status        VARCHAR(20) DEFAULT 'connected',
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, provider, label)
);

-- Deferred FK from projects.integration_id (added once).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_boslei_projects_integration'
  ) THEN
    ALTER TABLE boslei_projects
      ADD CONSTRAINT fk_boslei_projects_integration
      FOREIGN KEY (integration_id) REFERENCES boslei_integrations(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ── Update timestamps trigger ────────────────────────────────────
CREATE OR REPLACE FUNCTION boslei_touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_boslei_workspaces_uat ON boslei_workspaces;
CREATE TRIGGER trg_boslei_workspaces_uat
  BEFORE UPDATE ON boslei_workspaces
  FOR EACH ROW EXECUTE FUNCTION boslei_touch_updated_at();

DROP TRIGGER IF EXISTS trg_boslei_projects_uat ON boslei_projects;
CREATE TRIGGER trg_boslei_projects_uat
  BEFORE UPDATE ON boslei_projects
  FOR EACH ROW EXECUTE FUNCTION boslei_touch_updated_at();

DROP TRIGGER IF EXISTS trg_boslei_tickets_uat ON boslei_tickets;
CREATE TRIGGER trg_boslei_tickets_uat
  BEFORE UPDATE ON boslei_tickets
  FOR EACH ROW EXECUTE FUNCTION boslei_touch_updated_at();

DROP TRIGGER IF EXISTS trg_boslei_comments_uat ON boslei_comments;
CREATE TRIGGER trg_boslei_comments_uat
  BEFORE UPDATE ON boslei_comments
  FOR EACH ROW EXECUTE FUNCTION boslei_touch_updated_at();

-- ══════════════════════════════════════════════════════════════════
--  Seed: official templates (idempotent via partial unique index above)
-- ══════════════════════════════════════════════════════════════════

INSERT INTO boslei_templates (owner_id, name, description, icon, color, methodology, category, is_official, blueprint) VALUES
(NULL, 'Scrum ágil', 'Sprints de 2 semanas, backlog priorizado y ceremonias base.', '🏃', '#a78bfa', 'scrum', 'engineering', TRUE,
 '{
   "columns":[
     {"name":"Backlog","color":"#64748b","is_done":false},
     {"name":"Por hacer","color":"#94a3b8","is_done":false},
     {"name":"En progreso","color":"#3b82f6","is_done":false},
     {"name":"En review","color":"#f59e0b","is_done":false},
     {"name":"Hecho","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"frontend","color":"#60a5fa"},
     {"name":"backend","color":"#a78bfa"},
     {"name":"bug","color":"#ef4444"},
     {"name":"enhancement","color":"#22c55e"}
   ],
   "sprints":[
     {"name":"Sprint 1","goal":"Primer sprint del proyecto","status":"active","starts_at_offset":0,"ends_at_offset":14}
   ],
   "tickets":[
     {"title":"Kickoff del proyecto","type":"task","priority":"high","column":"Por hacer","sprint":"Sprint 1"},
     {"title":"Definir roles y responsabilidades","type":"task","priority":"medium","column":"Por hacer","sprint":"Sprint 1"},
     {"title":"Armar el primer release","type":"story","priority":"medium","column":"Backlog"}
   ]
 }'::jsonb),

(NULL, 'Kanban simple', 'Tablero continuo sin sprints. Ideal para soporte o personal.', '📋', '#34d399', 'kanban', 'general', TRUE,
 '{
   "columns":[
     {"name":"Pendientes","color":"#94a3b8","is_done":false},
     {"name":"En curso","color":"#0ea5e9","is_done":false},
     {"name":"Bloqueado","color":"#ef4444","is_done":false},
     {"name":"Listo","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"urgente","color":"#ef4444"},
     {"name":"idea","color":"#a78bfa"}
   ],
   "sprints":[],
   "tickets":[
     {"title":"Primera tarea","type":"task","priority":"medium","column":"Pendientes"}
   ]
 }'::jsonb),

(NULL, 'Bug tracker', 'Seguimiento de bugs con estados de triage, fix, verify.', '🐞', '#ef4444', 'kanban', 'engineering', TRUE,
 '{
   "columns":[
     {"name":"Triage","color":"#f59e0b","is_done":false},
     {"name":"Confirmado","color":"#eab308","is_done":false},
     {"name":"En fix","color":"#3b82f6","is_done":false},
     {"name":"Verificar","color":"#a855f7","is_done":false},
     {"name":"Cerrado","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"crítico","color":"#dc2626"},
     {"name":"regresión","color":"#f97316"},
     {"name":"p1","color":"#ef4444"},
     {"name":"p2","color":"#f59e0b"},
     {"name":"p3","color":"#64748b"}
   ],
   "sprints":[],
   "tickets":[
     {"title":"Bug de ejemplo","type":"bug","priority":"high","column":"Triage"}
   ]
 }'::jsonb),

(NULL, 'Lanzamiento de producto', 'Plan de 6 semanas para launch: investigación, build, GTM.', '🚀', '#f472b6', 'scrum', 'product', TRUE,
 '{
   "columns":[
     {"name":"Research","color":"#a78bfa","is_done":false},
     {"name":"Design","color":"#f472b6","is_done":false},
     {"name":"Build","color":"#3b82f6","is_done":false},
     {"name":"Launch","color":"#f59e0b","is_done":false},
     {"name":"Post-launch","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"discovery","color":"#a78bfa"},
     {"name":"ui","color":"#f472b6"},
     {"name":"api","color":"#3b82f6"},
     {"name":"gtm","color":"#f59e0b"}
   ],
   "sprints":[
     {"name":"Sprint Discovery","goal":"Research + especificación","status":"planned","starts_at_offset":0,"ends_at_offset":14},
     {"name":"Sprint Build 1","goal":"MVP vertical","status":"planned","starts_at_offset":14,"ends_at_offset":28},
     {"name":"Sprint Launch","goal":"Lanzamiento y marketing","status":"planned","starts_at_offset":28,"ends_at_offset":42}
   ],
   "tickets":[
     {"title":"Definir ICP","type":"task","priority":"high","column":"Research","sprint":"Sprint Discovery"},
     {"title":"Entrevistas con early adopters","type":"task","priority":"high","column":"Research","sprint":"Sprint Discovery"},
     {"title":"Wireframes hi-fi","type":"task","priority":"medium","column":"Design"},
     {"title":"Definir precios","type":"task","priority":"medium","column":"Research"},
     {"title":"Build landing page","type":"task","priority":"high","column":"Build","sprint":"Sprint Build 1"}
   ]
 }'::jsonb),

(NULL, 'Marketing mensual', 'Calendario editorial + campañas + métricas.', '📣', '#0ea5e9', 'kanban', 'marketing', TRUE,
 '{
   "columns":[
     {"name":"Ideas","color":"#a78bfa","is_done":false},
     {"name":"En producción","color":"#3b82f6","is_done":false},
     {"name":"Programado","color":"#f59e0b","is_done":false},
     {"name":"Publicado","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"instagram","color":"#ec4899"},
     {"name":"email","color":"#0ea5e9"},
     {"name":"blog","color":"#22c55e"},
     {"name":"paid","color":"#f59e0b"}
   ],
   "sprints":[],
   "tickets":[
     {"title":"Calendario editorial del mes","type":"task","priority":"high","column":"Ideas"},
     {"title":"Newsletter mensual","type":"task","priority":"medium","column":"Ideas"}
   ]
 }'::jsonb),

(NULL, 'Hogar y familia', 'Proyecto personal: compras, mantenimiento, viajes.', '🏡', '#22c55e', 'kanban', 'personal', TRUE,
 '{
   "columns":[
     {"name":"Ideas","color":"#a78bfa","is_done":false},
     {"name":"Esta semana","color":"#3b82f6","is_done":false},
     {"name":"En curso","color":"#0ea5e9","is_done":false},
     {"name":"Hecho","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"compras","color":"#f59e0b"},
     {"name":"mantenimiento","color":"#64748b"},
     {"name":"viaje","color":"#0ea5e9"},
     {"name":"familia","color":"#f472b6"}
   ],
   "sprints":[],
   "tickets":[
     {"title":"Lista de supermercado","type":"task","priority":"medium","column":"Esta semana"},
     {"title":"Revisar detector de humo","type":"task","priority":"low","column":"Ideas"}
   ]
 }'::jsonb),

(NULL, 'OKRs trimestrales', 'Objetivos y resultados clave del trimestre.', '🎯', '#f59e0b', 'timeline', 'strategy', TRUE,
 '{
   "columns":[
     {"name":"Drafts","color":"#64748b","is_done":false},
     {"name":"Aprobados","color":"#3b82f6","is_done":false},
     {"name":"En ejecución","color":"#0ea5e9","is_done":false},
     {"name":"Cerrado","color":"#22c55e","is_done":true}
   ],
   "labels":[
     {"name":"O1","color":"#f59e0b"},
     {"name":"O2","color":"#a78bfa"},
     {"name":"KR","color":"#0ea5e9"}
   ],
   "sprints":[],
   "tickets":[
     {"title":"O1 — Crecer MAUs 20%","type":"epic","priority":"high","column":"Aprobados"},
     {"title":"KR1 — Mejorar onboarding","type":"story","priority":"high","column":"Drafts"}
   ]
 }'::jsonb)
ON CONFLICT (name) WHERE owner_id IS NULL AND is_official = TRUE DO NOTHING;
