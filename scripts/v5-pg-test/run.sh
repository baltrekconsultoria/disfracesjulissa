#!/usr/bin/env bash
# Only ephemeral PostgreSQL in /tmp. Never inherits the live database connection.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [ "$(id -u)" = 0 ]; then
 STAGE=$(mktemp -d /tmp/v5-src-XXXXXX); chmod 755 "$STAGE"
 cp "$ROOT/docs/comercial-v5/sql/01_campanas_consentimiento.sql" "$STAGE/schema.sql"
 cp "$ROOT/scripts/v5-pg-test/"*.sql "$STAGE/"
 cp "$0" "$STAGE/run.sh"; chmod -R a+rX "$STAGE"; chmod 777 "$STAGE"
 set +e
 runuser -u nobody -- env PATH="${PGBIN:-/nix/store/zbbgwsv05pba938h8fkmwy13q8vnvgxk-postgresql-16.16/bin}:$PATH" V5_STAGE="$STAGE" bash "$STAGE/run.sh"
 RC=$?; rm -rf "$STAGE"; exit "$RC"
fi
D=$(mktemp -d /tmp/v5-pg-XXXXXX)
initdb -D "$D/data" -U postgres >/dev/null
pg_ctl -D "$D/data" -o "-k $D -p 55435 -c listen_addresses=''" -l "$D/log" start >/dev/null
trap 'pg_ctl -D "$D/data" stop -m fast >/dev/null; rm -rf "$D"' EXIT
export PGHOST="$D" PGPORT=55435 PGUSER=postgres PGDATABASE=postgres PGPASSWORD= PGSSLMODE=disable
for f in 00_stub.sql schema.sql 10_tests.sql; do echo "Loading $f (isolated)"; psql -X -q -v ON_ERROR_STOP=1 -f "$V5_STAGE/$f"; done

# New database session confirms data is persisted, not held by the first session.
psql -X -q -v ON_ERROR_STOP=1 -c "SET test.uid='00000000-0000-0000-0000-000000000001'; SELECT public.t_assert((SELECT count(*)=2 FROM public.listar_campanas_v5()),'campaigns recovered in a new session'); SELECT public.t_assert((SELECT count(*)=5 FROM public.campana_cambios),'audit recovered in new session'); SELECT public.t_assert((SELECT estado='revocado' FROM public.listar_consentimientos_v5('10000000-0000-0000-0000-000000000001') ORDER BY revision DESC LIMIT 1),'revocation recovered in new session');"
