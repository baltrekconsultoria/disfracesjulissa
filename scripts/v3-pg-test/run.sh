#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [ "$(id -u)" = 0 ]; then
 deno check "$ROOT/supabase/functions/kommo-cumpleanos-auto/index.ts" "$ROOT/supabase/functions/kommo-process-devoluciones/index.ts"
 STAGE=$(mktemp -d /tmp/v3-source-XXXXXX)
 mkdir -p "$STAGE/scripts/v3-pg-test" "$STAGE/drizzle/migrations" "$STAGE/docs/comercial-v3/sql" "$STAGE/supabase/functions"
 cp "$ROOT/scripts/v3-pg-test/"* "$STAGE/scripts/v3-pg-test/"
 cp "$ROOT/drizzle/migrations/"*.sql "$STAGE/drizzle/migrations/"
 cp "$ROOT/docs/comercial-v3/sql/02_consentimiento_operacion.sql" "$STAGE/docs/comercial-v3/sql/"
 cp -R "$ROOT/supabase/functions/." "$STAGE/supabase/functions/"
 chmod -R a+rX "$STAGE"; chmod 777 "$STAGE"
 set +e
 runuser -u nobody -- env PATH="${PGBIN:-/nix/store/zbbgwsv05pba938h8fkmwy13q8vnvgxk-postgresql-16.16/bin}:$PATH" bash "$STAGE/scripts/v3-pg-test/run.sh"
 RC=$?; rm -rf "$STAGE"; exit "$RC"
fi
D=$(mktemp -d /tmp/v3-pg-XXXXXX)
initdb -D "$D/data" -U postgres >/dev/null
pg_ctl -D "$D/data" -o "-k $D -p 55441 -c listen_addresses=''" -l "$D/server.log" start >/dev/null
trap 'pg_ctl -D "$D/data" stop -m fast >/dev/null; rm -rf "$D"' EXIT
export PGHOST="$D" PGPORT=55441 PGUSER=postgres PGDATABASE=postgres PGPASSWORD= PGSSLMODE=disable
unset PGSERVICE PGSERVICEFILE PGOPTIONS
q(){ psql -X -q -v ON_ERROR_STOP=1 "$@"; }
q -f "$ROOT/scripts/v3-pg-test/00_baseline.sql"
echo 'Loading REAL V5 canonical phone functions (byte-exact excerpt)'
sed -n '4,290p' "$ROOT/drizzle/migrations/0030_comercial_v5_05_normalizacion_telefonos.sql" > "$D/v5-phone.sql"
q -f "$D/v5-phone.sql"
for f in 0003_devoluciones_kommo_outbox 0013_comercial_cumpleanos_1a 0014_asegurar_cumpleanos_1a 0018_comercial_v3_solicitudes_cumpleanos 0019_cumpleanos_transicion_traza 0020_comercial_v3_automatizacion_cumpleanos 0035_comercial_v3_operacion_definitiva; do
 echo "Loading REAL numbered migration $f"; q -f "$ROOT/drizzle/migrations/$f.sql"
done
echo 'Loading V3 consent/authorization SQL byte-exact'
q -f "$ROOT/docs/comercial-v3/sql/02_consentimiento_operacion.sql"
q -f "$ROOT/scripts/v3-pg-test/10_tests.sql"
ACTOR=00000000-0000-4000-8000-000000000001
RACE_CREATE=a0000000-0000-4000-8000-000000000007
C="SET ROLE service_role; SELECT public.cumpleanos_solicitud_desde_devolucion('$RACE_CREATE','$ACTOR',48);"
q -c "$C" >"$D/create-a.out" & P1=$!
q -c "$C" >"$D/create-b.out" & P2=$!
wait "$P1"; wait "$P2"
q -c "SELECT public.t_assert((SELECT count(*)=1 FROM public.cumpleanos_solicitudes WHERE outbox_id='$RACE_CREATE'),'two concurrent creators persist exactly one request');"
RACE_CLAIM=a0000000-0000-4000-8000-000000000008
C="SET ROLE service_role; SELECT public.claim_kommo_devolucion_outbox_exacto(gen_random_uuid(),gen_random_uuid(),'2026-12-13T00:00:00Z','$RACE_CLAIM');"
q -c "$C" >"$D/claim-a.out" & P1=$!
q -c "$C" >"$D/claim-b.out" & P2=$!
wait "$P1"; wait "$P2"
q -c "SELECT public.t_assert((SELECT estado='procesando' AND intentos=1 FROM public.kommo_devolucion_outbox WHERE id='$RACE_CLAIM'),'two exact claims produce one claim and one attempt'); SELECT public.t_assert((SELECT estado='etapa_confirmada' FROM public.kommo_devolucion_outbox WHERE id='a0000000-0000-4000-8000-000000000001'),'historical remains unchanged after concurrent QA');"
RACE_RECON=a0000000-0000-4000-8000-000000000011
C="SET ROLE service_role; SELECT public.claim_kommo_devolucion_reconciliacion(gen_random_uuid(),gen_random_uuid(),'2026-12-13T00:00:00Z',now()-interval '10 minutes','$RACE_RECON');"
q -c "$C" >"$D/recon-a.out" & P1=$!
q -c "$C" >"$D/recon-b.out" & P2=$!
wait "$P1"; wait "$P2"
q -c "SELECT public.t_assert((SELECT claim_generation=1 FROM public.kommo_devolucion_outbox WHERE id='$RACE_RECON'),'two concurrent reconciliations produce exactly one new owner');"
RACE_FENCE=c0000000-0000-4000-8000-000000000013
q -c "SELECT public.cumpleanos_solicitud_desde_devolucion('$RACE_FENCE','$ACTOR',48);" >"$D/fence-create.out"
FENCE_ID=$(q -t -A -c "SELECT id FROM public.cumpleanos_solicitudes WHERE outbox_id='$RACE_FENCE';")
C="SET ROLE service_role; SELECT public.cumpleanos_solicitud_autorizar_bot('$FENCE_ID','$ACTOR','+51910000013','{\"habilitado\":true}',NULL);"
q -c "$C" >"$D/fence-a.out" & P1=$!
q -c "$C" >"$D/fence-b.out" & P2=$!
wait "$P1"; wait "$P2"
q -c "SELECT public.t_assert((SELECT estado='bot_iniciado' AND bot_iniciado_at IS NOT NULL FROM public.cumpleanos_solicitudes WHERE id='$FENCE_ID'),'two concurrent final fences reserve one remote attempt');"
test "$(cat "$D/fence-a.out" "$D/fence-b.out" | rg -c '\"ok\":\s*true')" -eq 1
echo 'V3 REAL SQL isolated suite OK'
