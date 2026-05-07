#!/usr/bin/env bash
# Apply Boslei's schema + seed to the running homelearn-db container.
# Idempotent: detects an existing install via the boslei_workspaces table
# and skips. Re-run after pulling new schema changes only if you've also
# bumped the schema files to be re-runnable (CREATE … IF NOT EXISTS, etc.).
set -euo pipefail

CONTAINER="${BOSLEI_DB_CONTAINER:-homelearn-db}"
DB_NAME="${BOSLEI_DB_NAME:-homelearn}"
DB_USER="${BOSLEI_DB_USER:-homelearn_user}"
DB_DIR="$(cd "$(dirname "$0")/.." && pwd)/database"

if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  echo "✗ container '$CONTAINER' is not running. Start the Centro-Hogar stack first." >&2
  exit 1
fi

run_sql() {
  docker exec -i "$CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 < "$1"
}

exists=$(docker exec -i "$CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -tAc \
  "SELECT to_regclass('public.boslei_workspaces') IS NOT NULL")

if [ "$exists" != "t" ]; then
  echo "→ Installing Boslei schema in '$DB_NAME'…"
  # Prefer the consolidated, idempotent DDL; fall back to the legacy split files
  # so existing checkouts that haven't pulled the new layout still work.
  if [ -f "$DB_DIR/initial_ddl_boslei.sql" ]; then
    echo "  · initial_ddl_boslei.sql"
    run_sql "$DB_DIR/initial_ddl_boslei.sql"
  else
    for f in "$DB_DIR"/init/01_boslei_schema.sql "$DB_DIR"/init/02_boslei_seed.sql; do
      echo "  · $(basename "$f")"
      run_sql "$f"
    done
  fi
else
  echo "✓ Boslei base schema already present."
fi

# Migrations are idempotent — apply unconditionally so existing installs
# pick up new columns/indexes without needing a marker table.
if [ -d "$DB_DIR/migrations" ]; then
  shopt -s nullglob
  migrations=("$DB_DIR"/migrations/*.sql)
  if [ ${#migrations[@]} -gt 0 ]; then
    echo "→ Applying migrations…"
    for f in "${migrations[@]}"; do
      echo "  · $(basename "$f")"
      run_sql "$f"
    done
  fi
fi

echo "✓ Done."
