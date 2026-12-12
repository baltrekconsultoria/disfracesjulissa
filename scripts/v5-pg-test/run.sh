#!/usr/bin/env bash
# Only ephemeral PostgreSQL in /tmp. Never inherits the live database connection.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [ "$(id -u)" = 0 ]; then
 STAGE=$(mktemp -d /tmp/v5-src-XXXXXX); chmod 755 "$STAGE"
 cp "$ROOT/docs/comercial-v5/sql/01_campanas_consentimiento.sql" "$STAGE/schema.sql"
 cp "$ROOT/docs/comercial-v5/sql/02_campanas_ejecucion.sql" "$STAGE/schema2.sql"
 cp "$ROOT/docs/comercial-v5/sql/03_baja_consentimiento.sql" "$STAGE/schema3.sql"
 cp "$ROOT/docs/comercial-v5/sql/04_autorizaciones_qa.sql" "$STAGE/schema4.sql"
 cp "$ROOT/docs/comercial-v5/sql/05_normalizacion_telefonos.sql" "$STAGE/schema5.sql"
 cp "$ROOT/docs/comercial-v5/sql/06_ventana_qa.sql" "$STAGE/schema6.sql"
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
for f in 00_stub.sql schema.sql 10_tests.sql 15_stub_ejecucion.sql schema2.sql schema3.sql schema4.sql schema5.sql 20_ejecucion_tests.sql 30_concurrencia.sql 40_baja_tests.sql 50_autorizaciones_qa_tests.sql; do echo "Loading $f (isolated)"; psql -X -q -v ON_ERROR_STOP=1 -f "$V5_STAGE/$f"; done

# Two sessions confirm the same QA recipient; row locking and consumption allow only one true.
Q="60000000-0000-0000-0000-000000000005"
psql -X -q -v ON_ERROR_STOP=1 -c "INSERT INTO public.t_qa_confirm SELECT 'w1',public.confirmar_antes_de_envio_v5(id,claim_token) FROM public.t_qa_token; INSERT INTO public.t_qa_confirm SELECT 'w1-second',public.confirmar_antes_de_envio_v5(id,claim_token) FROM public.t_qa_token;" &
Q1=$!
psql -X -q -v ON_ERROR_STOP=1 -c "INSERT INTO public.t_qa_confirm SELECT 'w2',public.confirmar_antes_de_envio_v5(id,claim_token) FROM public.t_qa_token;"
wait $Q1
psql -X -q -v ON_ERROR_STOP=1 -c "SELECT public.t_assert((SELECT count(*)=3 AND count(*) FILTER(WHERE resultado)=1 FROM public.t_qa_confirm),'simultaneous QA confirmations allow exactly one external call'); SELECT public.t_assert((SELECT estado='consumida' FROM public.campana_qa_autorizaciones WHERE campana_id='$Q'),'simultaneous QA consumed once'); SELECT public.registrar_resultado_v5(id,claim_token,'pendiente','{\"codigo\":\"HTTP_429\",\"no_recibido\":true}') FROM public.campana_destinatarios WHERE campana_id='$Q'; SELECT public.t_assert((SELECT estado='error_definitivo' FROM public.campana_destinatarios WHERE campana_id='$Q'),'QA 429 never returns to pending'); SELECT public.t_assert((SELECT count(*)=0 FROM public.reclamar_destinatarios_v5('$Q',1)),'QA single attempt cannot be reclaimed');"
psql -X -q -v ON_ERROR_STOP=1 -f "$V5_STAGE/55_baja_qa_tests.sql"
psql -X -q -v ON_ERROR_STOP=1 -f "$V5_STAGE/60_normalizacion_tests.sql"

# New database session confirms data is persisted, not held by the first session.
psql -X -q -v ON_ERROR_STOP=1 -c "SET test.uid='00000000-0000-0000-0000-000000000001'; SELECT public.t_assert((SELECT count(*)=2 FROM public.listar_campanas_v5() WHERE id::text LIKE '2%'),'campaigns recovered in a new session'); SELECT public.t_assert((SELECT count(*)=5 FROM public.campana_cambios WHERE campana_id::text LIKE '2%'),'audit recovered in new session'); SELECT public.t_assert((SELECT estado='revocado' FROM public.listar_consentimientos_v5('10000000-0000-0000-0000-000000000001') ORDER BY revision DESC LIMIT 1),'revocation recovered in new session');"

# Two simultaneous processors: SKIP LOCKED must hand out disjoint recipients.
C="40000000-0000-0000-0000-000000000001"
psql -X -q -v ON_ERROR_STOP=1 -c "BEGIN; INSERT INTO public.t_claims SELECT id,'w1' FROM public.reclamar_destinatarios_v5('$C',8); SELECT pg_sleep(2); COMMIT;" &
P1=$!; sleep 0.5
psql -X -q -v ON_ERROR_STOP=1 -c "INSERT INTO public.t_claims SELECT id,'w2' FROM public.reclamar_destinatarios_v5('$C',8);"
wait $P1
psql -X -q -v ON_ERROR_STOP=1 -c "SELECT public.t_assert((SELECT count(*)=16 AND count(DISTINCT id)=16 AND count(DISTINCT worker)=2 FROM public.t_claims),'two processors claim disjoint rows');"
# Pause stops further claims; cancel leaves accepted/processing evidence and cancels only pending.
psql -X -q -v ON_ERROR_STOP=1 -c "SET test.uid='00000000-0000-0000-0000-000000000001'; SELECT public.transicion_campana_v5('$C',1,'pausada'); SELECT public.t_assert((SELECT count(*)=0 FROM public.reclamar_destinatarios_v5('$C',10)),'paused campaign claims nothing'); SELECT public.t_assert(NOT public.confirmar_antes_de_envio_v5(d.id,d.claim_token),'pre-send check stops paused') FROM public.campana_destinatarios d WHERE d.id=(SELECT id FROM public.t_claims LIMIT 1); SELECT public.t_assert((SELECT estado='pendiente' FROM public.campana_destinatarios WHERE id=(SELECT id FROM public.t_claims LIMIT 1)),'paused claim returned to pending'); SELECT public.transicion_campana_v5('$C',1,'cancelada'); SELECT public.t_assert((SELECT count(*) FILTER (WHERE estado='cancelado')=5 AND count(*) FILTER (WHERE estado='procesando')=15 FROM public.campana_destinatarios WHERE campana_id='$C'),'cancel only pending; in-flight kept for reconciliation'); SELECT public.t_assert(NOT public.confirmar_antes_de_envio_v5(d.id,d.claim_token),'cancelled stops before external call') FROM public.campana_destinatarios d WHERE d.id=(SELECT id FROM public.t_claims OFFSET 1 LIMIT 1); SELECT public.t_assert((SELECT estado='cancelado' FROM public.campana_destinatarios WHERE id=(SELECT id FROM public.t_claims OFFSET 1 LIMIT 1)),'cancelled in-flight not sent');"
# Uncertain result is never auto-retried.
psql -X -q -v ON_ERROR_STOP=1 -c "SET test.uid='00000000-0000-0000-0000-000000000001'; UPDATE public.campanas SET estado='en_ejecucion' WHERE id='$C'; CREATE TEMP TABLE x AS SELECT * FROM public.campana_destinatarios WHERE campana_id='$C' AND estado='procesando' LIMIT 1; SELECT public.confirmar_antes_de_envio_v5(id,claim_token) FROM x; SELECT public.registrar_resultado_v5(id,claim_token,'pendiente','{\"timeout\":true}') FROM x; SELECT public.t_assert((SELECT estado='incierto' FROM public.campana_destinatarios WHERE id=(SELECT id FROM x)),'timeout after request becomes uncertain, not pending'); SELECT public.t_assert((SELECT count(*)=0 FROM public.reclamar_destinatarios_v5('$C',50) r WHERE r.id=(SELECT id FROM x)),'uncertain never reclaimed');"
psql -X -q -v ON_ERROR_STOP=1 -f "$V5_STAGE/schema6.sql"
psql -X -q -v ON_ERROR_STOP=1 -f "$V5_STAGE/70_ventana_tests.sql"
# Final consumption by two independent sessions must allow exactly one irreversible attempt.
W=$(psql -X -qt -v ON_ERROR_STOP=1 -c "SET test.uid='00000000-0000-0000-0000-000000000001'; SELECT public.t_ventana_reset();" | tr -d '[:space:]')
QSQL="INSERT INTO public.t_ventana_race SELECT public.consumir_ventana_qa_v5('$W','3f2629f3-02ff-409a-9580-865785a4929c',1,76347399,'00000000-0000-0000-0000-000000000001');"
psql -X -q -v ON_ERROR_STOP=1 -c "$QSQL" &
V1=$!
psql -X -q -v ON_ERROR_STOP=1 -c "$QSQL"
wait "$V1"
psql -X -q -v ON_ERROR_STOP=1 -c "SELECT public.t_assert((SELECT count(*)=2 AND count(*) FILTER(WHERE r->>'ok'='true')=1 FROM public.t_ventana_race),'exclusive window two simultaneous calls allow exactly one attempt'); SELECT public.t_assert((SELECT intentos=1 FROM public.campana_destinatarios WHERE campana_id='3f2629f3-02ff-409a-9580-865785a4929c'),'window race keeps one attempt');"
echo "V5 execution isolated suite OK"
