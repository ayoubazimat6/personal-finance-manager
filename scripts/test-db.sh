#!/usr/bin/env bash
# Applique les migrations sur un PostgreSQL VIDE et LOCAL, puis lance les tests de sécurité et d'intégrité.
# Usage : TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/postgres scripts/test-db.sh
set -euo pipefail
: "${TEST_DATABASE_URL:?Indique une base locale vide}"
[[ "$TEST_DATABASE_URL" =~ @(127\.0\.0\.1|localhost)[:/] ]] || { echo "Refusé : la base doit être locale." >&2; exit 1; }
cd "$(dirname "$0")/.."
run() { psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -q "$@"; }
run -f supabase/tests/00_auth_shim.sql
for file in supabase/migrations/*.sql; do run -1 -f "$file"; done
run -f supabase/tests/database.test.sql
