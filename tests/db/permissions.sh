#!/bin/bash
# Database permissions check (OUR DESIGN, security 2026-12-27). Builds a throwaway local Postgres from supabase/migrations
# (no real data, no network), lists everything a visitor (anon) or a signed-in user (authenticated) may reach, and compares
# with tests/db/permissions.baseline.txt. Exit 1 = something changed: review every line. If the change is intended, run
#   bash tests/db/permissions.sh --update
# and commit the new baseline together with the migration.
set -euo pipefail
export LC_ALL=C.UTF-8
HERE=$(cd "$(dirname "$0")" && pwd); REPO=$(cd "$HERE/../.." && pwd)
BIN=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)
DIR=$(mktemp -d /tmp/permdb.XXXXXX); PORT=5507
if [ "$(id -u)" = 0 ]; then chown postgres "$DIR"; AS() { su postgres -c "$1"; }; else AS() { bash -c "$1"; }; fi
trap 'AS "$BIN/pg_ctl -D $DIR/data -m immediate stop >/dev/null 2>&1" || true; rm -rf "$DIR"' EXIT
AS "$BIN/initdb -D $DIR/data -U postgres -A trust >/dev/null"
AS "$BIN/pg_ctl -D $DIR/data -o '-p $PORT -k $DIR -c listen_addresses=' -l $DIR/log -w start >/dev/null"
P="psql -h $DIR -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$P -f "$HERE/prelude.sql" >/dev/null
for f in "$REPO"/supabase/migrations/*.sql; do
  sed 's/^create extension if not exists pg_net;//' "$f" | $P -f - >/dev/null 2>"$DIR/err" || { echo "FAILED to apply $f"; cat "$DIR/err"; exit 2; }
done
$P -c "grant usage on schema public to anon, authenticated"
Q="$P -tAF|"
{
  $Q -c "select 'table-without-rls', n.nspname, c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity"
  for r in anon authenticated; do
    $Q -c "select 'table-access', '$r', c.relname, string_agg(p, ',' order by p) from pg_class c join pg_namespace n on n.oid=c.relnamespace, unnest(array['SELECT','INSERT','UPDATE','DELETE']) p where n.nspname='public' and c.relkind in ('r','p','v','m') and has_table_privilege('$r', c.oid, p) group by c.relname"
    $Q -c "select 'function', '$r', p.oid::regprocedure, case when p.prosecdef then 'definer' else 'invoker' end from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','app_private') and has_function_privilege('$r', p.oid, 'EXECUTE') and has_schema_privilege('$r', n.oid, 'USAGE')"
    $Q -c "select 'policy', '$r', tablename, policyname, cmd, qual, with_check from pg_policies where schemaname='public' and ('$r' = any(roles) or 'public' = any(roles))"
  done
} | LC_ALL=C sort > "$DIR/now.txt"
BASE="$HERE/permissions.baseline.txt"
if [ "${1:-}" = "--update" ]; then cp "$DIR/now.txt" "$BASE"; echo "baseline updated: $(wc -l < "$BASE") lines"; exit 0; fi
if diff "$BASE" "$DIR/now.txt"; then echo "permissions: no change"; else echo "permissions: CHANGED (review every line above)"; exit 1; fi
