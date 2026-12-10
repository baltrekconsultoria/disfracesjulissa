#!/usr/bin/env bash
# Always creates its own disposable container. Never accepts a database URL.
set -Eeuo pipefail
mode="${1:-empty}"
[[ "$mode" == empty || "$mode" == historical-fixture ]] || exit 2
variant="${2:-experimental}"
[[ "$variant" == candidate || "$variant" == experimental ]] || exit 2
# Fail closed if an experimental identifier leaks back into production migrations.
if grep -R -n -E --include='*.sql' 'consentimiento_comercial_eventos|consentimiento_comercial_secuencia|registrar_consentimiento_qa|consultar_consentimiento_qa' supabase/migrations; then
  echo 'Experimental consent object found in production migrations' >&2; exit 1
fi
name="dj-qa-${GITHUB_RUN_ID:-local}-$$"
image='supabase/postgres:15.8.1.085'
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker pull "$image"
docker run -d --name "$name" --network none \
  -e POSTGRES_PASSWORD=synthetic-local-only -e POSTGRES_DB=postgres \
  "$image" postgres -c shared_preload_libraries=pg_cron,pg_net \
  -c cron.database_name=postgres -c cron.launch_active_jobs=off >/dev/null
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none
test "$(docker inspect -f '{{len .HostConfig.PortBindings}}' "$name")" = 0
for _ in $(seq 1 120); do
  # pg_isready alone can catch the temporary initialization server, which is
  # stopped and restarted by the image entrypoint after bootstrap.
  if docker logs "$name" 2>&1 | grep 'PostgreSQL init process complete' >/dev/null && \
     docker exec "$name" pg_isready -U postgres -d postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker logs "$name" 2>&1 | grep 'PostgreSQL init process complete' >/dev/null
docker exec "$name" pg_isready -U postgres -d postgres
psql=(docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres)
test "$("${psql[@]}" -Atc "show cron.launch_active_jobs")" = off
for file in supabase/migrations/*.sql; do
  if [[ "$mode" == historical-fixture && "$file" == *20260217183927_71b04fc7-0d8b-4064-9ae3-33f00ecbed1b.sql ]]; then
    echo 'Seeding one synthetic inventory record required by historical setval migration'
    "${psql[@]}" < scripts/qa/historical-fixture.sql
  fi
  if [[ "$mode" == historical-fixture && "$file" == *20260601024006_bf8b75d9-d566-4da9-8390-1af75e49bf44.sql ]]; then
    echo 'Adding minimal Storage compatibility shim; this is not a Storage integration test'
    "${psql[@]}" < scripts/qa/storage-shim.sql
  fi
  if [[ "$mode" == historical-fixture && "$file" == *20260603012416_ea71da06-1c39-4799-b53f-bb5dcbb1de13.sql ]]; then
    echo 'Adding minimal Realtime schema shim; no Realtime service is running'
    "${psql[@]}" < scripts/qa/realtime-shim.sql
  fi
  if [[ "$mode" == historical-fixture && "$file" == *20260819140823_dea754a4-dfc9-40a8-82bd-0627dea182dc.sql ]]; then
    [[ "$(sha256sum "$file" | cut -d' ' -f1)" == a71ea099e722f7e367088e6a11e9c97608a4174bc1c1316e63a52f2d024d7010 ]] || exit 1
    echo 'Preinstalling pg_cron in its required schema with job execution disabled'
    "${psql[@]}" -c 'CREATE EXTENSION IF NOT EXISTS pg_cron;'
    test "$("${psql[@]}" -Atc 'show cron.launch_active_jobs')" = off
    echo 'Applying preceding DDL only; person-independent scheduler registration is omitted in QA'
    awk '/^DO \$\$/ {exit} {print}' "$file" | "${psql[@]}"
    test "$("${psql[@]}" -Atc 'select count(*) from cron.job')" = 0
    continue
  fi
  # These historical files contain person-specific statements. Never execute
  # them against QA data. Pin source hashes so future changes fail closed.
  if [[ "$file" == *20260324211741_b146916d-aeb4-482d-8ea5-2b6bc69dcf39.sql ]]; then
    [[ "$(sha256sum "$file" | cut -d' ' -f1)" == 2398252df6772cda1a501df1011202e16b281a427c1acaa95753fbba25be98d2 ]] || exit 1
    [[ "$mode" == historical-fixture ]] || { echo 'Personal-data migration blocked in empty mode'; exit 1; }
    echo 'Applying synthetic substitute for person-specific data migration (not exact replay)'
    "${psql[@]}" < scripts/qa/synthetic-user.sql
    continue
  fi
  if [[ "$file" == *20260528142501_8dfffff5-b23e-4f05-a880-9e226287318d.sql ]]; then
    [[ "$(sha256sum "$file" | cut -d' ' -f1)" == 06d26833a5de3a7c1680de08f950527bb28b72c64b787386d2405a9b4b1c4b3b ]] || exit 1
    [[ "$mode" == historical-fixture ]] || { echo 'Personal-data migration blocked in empty mode'; exit 1; }
    echo 'Applying schema/policies while excluding the person-specific UPDATE (not exact replay)'
    sed -e '/^--/d' -e '/^UPDATE public\.profiles SET exclude_from_metrics = true WHERE dni = /d' "$file" | "${psql[@]}"
    continue
  fi
  echo "Applying $file"
  "${psql[@]}" < "$file" || { echo "Migration failed: $file" >&2; exit 1; }
  if [[ "$mode" == historical-fixture && "$file" == *20260217183927_71b04fc7-0d8b-4064-9ae3-33f00ecbed1b.sql ]]; then
    "${psql[@]}" -c "DELETE FROM public.disfraces WHERE sku='DJ-000001' AND nombre='QA INVENTARIO FICTICIO';"
  fi
done
echo 'Migration replay completed with documented substitutions. Checking invariants.'
"${psql[@]}" -c "DO \$\$ BEGIN IF to_regclass('public.cliente_consentimiento_comercial') IS NOT NULL THEN RAISE EXCEPTION 'Legacy QA-only table leaked into candidate schema'; END IF; END \$\$;"
"${psql[@]}" < scripts/qa/borrado-sin-consentimiento.sql
# Model a possible pre-existing legacy table only for the compatibility tests.
"${psql[@]}" < scripts/qa/consentimiento-legacy-fixture.sql
if [[ "$variant" == experimental ]]; then
  echo 'Installing experimental QA-only consent fixture and delete override'
  "${psql[@]}" < scripts/qa/consentimiento-eventos-fixture.sql
  "${psql[@]}" < scripts/qa/consentimiento-borrado-override.sql
else
  "${psql[@]}" -c "DO \$\$ BEGIN IF to_regclass('public.consentimiento_comercial_eventos') IS NOT NULL OR to_regclass('public.consentimiento_comercial_secuencia') IS NOT NULL OR to_regprocedure('public.registrar_consentimiento_qa(uuid,uuid,text,text,text,text,text,text)') IS NOT NULL OR to_regprocedure('public.consultar_consentimiento_qa(uuid,text,text)') IS NOT NULL OR position('consentimiento_comercial_eventos' in pg_get_functiondef('public.admin_gestionar_cliente(uuid,text)'::regprocedure)) > 0 THEN RAISE EXCEPTION 'QA object leaked into candidate'; END IF; END \$\$;"
fi
"${psql[@]}" < scripts/qa/schema-checks.sql
"${psql[@]}" < scripts/qa/rls-checks.sql
"${psql[@]}" < scripts/qa/auth-shim.sql
"${psql[@]}" < supabase/tests/devoluciones_kommo_outbox.sql
echo "QA $variant: cumpleaños, eliminación y rollback"
"${psql[@]}" < scripts/qa/cumpleanos-1a.sql
"${psql[@]}" < scripts/qa/cliente-borrado.sql
"${psql[@]}" < scripts/qa/borrado-cumpleanos-cascade.sql
echo "QA $variant: concurrencia de cumpleaños y eliminación"
"${psql[@]}" < scripts/qa/cumpleanos-concurrencia-setup.sql
# Two database sessions: wait until writer A has updated and is sleeping while
# holding its transaction lock before starting the stale writer B.
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < scripts/qa/cumpleanos-concurrencia-a.sql &
writer_pid=$!
ready=false
for _ in $(seq 1 100); do
  if [[ "$("${psql[@]}" -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='qa_cumpleanos_a' AND wait_event='PgSleep'")" == 1 ]]; then ready=true; break; fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then wait "$writer_pid" || true; echo 'Writer A did not acquire lock' >&2; exit 1; fi
"${psql[@]}" < scripts/qa/cumpleanos-concurrencia-b.sql
wait "$writer_pid"
"${psql[@]}" -c "INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000081','QA CARRERA BORRADO')"
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < scripts/qa/cliente-borrado-concurrencia-a.sql &
delete_pid=$!
ready=false
for _ in $(seq 1 100); do
  if [[ "$("${psql[@]}" -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='qa_delete_a' AND wait_event='PgSleep'")" == 1 ]]; then ready=true; break; fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then wait "$delete_pid" || true; echo 'Delete session did not acquire lock' >&2; exit 1; fi
"${psql[@]}" < scripts/qa/cliente-borrado-concurrencia-b.sql
wait "$delete_pid"
"${psql[@]}" < scripts/qa/cliente-borrado-carreras-setup.sql
for escenario in consentimiento alquiler; do
  docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "scripts/qa/cliente-borrado-carrera-${escenario}.sql" &
  race_pid=$!
  ready=false
  for _ in $(seq 1 100); do
    if [[ "$("${psql[@]}" -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='qa_${escenario}_writer' AND wait_event='PgSleep'")" == 1 ]]; then ready=true; break; fi
    sleep 0.1
  done
  if [[ "$ready" != true ]]; then wait "$race_pid" || true; echo 'Race writer did not reach uncommitted state' >&2; exit 1; fi
  "${psql[@]}" < "scripts/qa/cliente-borrado-carrera-${escenario}-reader.sql"
  wait "$race_pid"
done
echo "QA $variant: métricas y concurrencia de clasificación"
"${psql[@]}" < scripts/qa/segmentos-2a.sql
"${psql[@]}" < scripts/qa/segmentos-concurrente-setup.sql
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < scripts/qa/segmentos-concurrente-writer.sql &
writer_pid=$!
ready=false
for _ in $(seq 1 100); do
  if [[ "$("${psql[@]}" -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='qa_segment_writer' AND wait_event='PgSleep'")" == 1 ]]; then ready=true; break; fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then wait "$writer_pid" || true; echo 'Writer did not reach uncommitted state' >&2; exit 1; fi
"${psql[@]}" < scripts/qa/segmentos-concurrente-before.sql
wait "$writer_pid"
"${psql[@]}" < scripts/qa/segmentos-concurrente-after.sql
if [[ "$variant" == experimental ]]; then
"${psql[@]}" < scripts/qa/consentimiento-v1.sql
"${psql[@]}" -c "INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000111','QA CONSENT CONCURRENTE')"
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < scripts/qa/consentimiento-concurrente-a.sql &
consent_pid=$!
ready=false
for _ in $(seq 1 100); do
  if [[ "$("${psql[@]}" -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='qa_consent_v1' AND wait_event='PgSleep'")" == 1 ]]; then ready=true; break; fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then wait "$consent_pid" || true; echo 'Consent writer did not acquire lock' >&2; exit 1; fi
"${psql[@]}" < scripts/qa/consentimiento-concurrente-b.sql
wait "$consent_pid"
fi

# The actual delete RPC retains its table lock until transaction commit. Test
# an unrelated customer's send with a separate session, without external I/O.
"${psql[@]}" -c "INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000121','QA CONTENCION BORRAR'),('00000000-0000-4000-8000-000000000122','QA CONTENCION OTRO')"
"${psql[@]}" -c "INSERT INTO public.kommo_envios(numero_contrato,tipo,cliente_id) VALUES ('QA-CONTENCION-UPDATE','ACEPTADO','00000000-0000-4000-8000-000000000122')"
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < scripts/qa/contencion-borrado-a.sql &
holder=$!
ready=false
for _ in $(seq 1 100); do
  if [[ "$("${psql[@]}" -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='qa_contencion_delete' AND wait_event='PgSleep'")" == 1 ]]; then ready=true; break; fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then wait "$holder" || true; echo 'Delete did not hold expected lock' >&2; exit 1; fi
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < scripts/qa/contencion-envio-b.sql &
waiter=$!
ready=false
for _ in $(seq 1 30); do
  if [[ "$("${psql[@]}" -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='qa_contencion_envio' AND wait_event_type='Lock'")" == 1 ]]; then ready=true; break; fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then wait "$holder" || true; wait "$waiter" || true; echo 'Expected lock contention not observed' >&2; exit 1; fi
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < scripts/qa/contencion-update-c.sql &
updater=$!
ready=false
for _ in $(seq 1 30); do
  if [[ "$("${psql[@]}" -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='qa_contencion_update' AND wait_event_type='Lock'")" == 1 ]]; then ready=true; break; fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then wait "$holder" || true; wait "$waiter" || true; wait "$updater" || true; echo 'Expected update contention not observed' >&2; exit 1; fi
"${psql[@]}" -c "SELECT a.application_name, a.wait_event_type, a.wait_event, clock_timestamp()-a.xact_start AS transaction_age, l.mode, l.granted, pg_blocking_pids(a.pid) AS blocking_pids FROM pg_stat_activity a JOIN pg_locks l ON l.pid=a.pid WHERE a.application_name IN ('qa_contencion_delete','qa_contencion_envio','qa_contencion_update') AND l.relation='public.kommo_envios'::regclass ORDER BY a.application_name,l.granted;"
wait "$holder"
wait "$waiter"
wait "$updater"
"${psql[@]}" -c "DO \$\$ BEGIN IF EXISTS(SELECT 1 FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000121') OR NOT EXISTS(SELECT 1 FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000122') OR (SELECT count(*) FROM public.kommo_envios WHERE numero_contrato IN ('QA-CONTENCION-AJENA','QA-CONTENCION-AJENA-2','QA-CONTENCION-AJENA-3')) <> 3 OR NOT EXISTS(SELECT 1 FROM public.kommo_envios WHERE numero_contrato='QA-CONTENCION-UPDATE' AND estado='error') THEN RAISE EXCEPTION 'Integridad de contención falló'; END IF; END \$\$;"

echo 'Diagnóstico: eliminación durante un envío simulado fuera de transacción; no se realiza E/S externa'
"${psql[@]}" -c "INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000123','QA ENVIO EN CURSO'); INSERT INTO public.contratos(numero_contrato,cliente_id,cliente_nombre_snapshot) VALUES ('QA-ENVIO-EN-CURSO','00000000-0000-4000-8000-000000000123','QA'); INSERT INTO public.kommo_envios(numero_contrato,tipo,cliente_id) VALUES ('QA-ENVIO-EN-CURSO','ACEPTADO','00000000-0000-4000-8000-000000000123');"
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < scripts/qa/envio-en-curso-worker.sql &
worker=$!
ready=false
for _ in $(seq 1 100); do
  if [[ "$("${psql[@]}" -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name='qa_envio_en_curso' AND wait_event='PgSleep'")" == 1 ]]; then ready=true; break; fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then wait "$worker" || true; echo 'Worker did not reach simulated external operation' >&2; exit 1; fi
"${psql[@]}" < scripts/qa/envio-en-curso-delete.sql
wait "$worker"
