-- ══════════════════════════════════════════════════════════════════
--  001 — Sync columns for external providers (Notion, Trello, …)
--  Idempotent: safe to re-run on installs that already have these.
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE boslei_projects     ADD COLUMN IF NOT EXISTS integration_id INTEGER;
ALTER TABLE boslei_projects     ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMP;

ALTER TABLE boslei_tickets      ADD COLUMN IF NOT EXISTS remote_id        VARCHAR(80);
ALTER TABLE boslei_tickets      ADD COLUMN IF NOT EXISTS remote_synced_at TIMESTAMP;

ALTER TABLE boslei_columns      ADD COLUMN IF NOT EXISTS remote_id VARCHAR(80);
ALTER TABLE boslei_labels       ADD COLUMN IF NOT EXISTS remote_id VARCHAR(80);

ALTER TABLE boslei_integrations ADD COLUMN IF NOT EXISTS meta JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS uq_boslei_tickets_remote
  ON boslei_tickets(project_id, remote_id) WHERE remote_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_boslei_columns_remote
  ON boslei_columns(project_id, remote_id) WHERE remote_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_boslei_labels_remote
  ON boslei_labels(project_id, remote_id) WHERE remote_id IS NOT NULL;

-- Add the FK only if it doesn't exist (named constraint, so easy to detect).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_boslei_projects_integration'
  ) THEN
    ALTER TABLE boslei_projects
      ADD CONSTRAINT fk_boslei_projects_integration
      FOREIGN KEY (integration_id) REFERENCES boslei_integrations(id) ON DELETE SET NULL;
  END IF;
END$$;
