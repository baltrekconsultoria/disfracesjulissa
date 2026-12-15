#!/usr/bin/env bash
# Comercial V5 — ejecución general. Ephemeral PostgreSQL in /tmp with the REAL numbered migrations; Kommo is simulated.
# Never inherits the live database connection.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [ "$(id -u)" = 0 ]; then
 STAGE=$(mktemp -d /tmp/v5ej-source-XXXXXX)
 mkdir -p "$STAGE/scripts" "$STAGE/drizzle/migrations" "$STAGE/docs/comercial-v5/sql" "$STAGE/supabase/migrations" "$STAGE/supabase/functions"
 cp -R "$ROOT/scripts/qa-503-pg-test" "$ROOT/scripts/v5-ejecucion-pg-test" "$STAGE/scripts/"
 cp "$ROOT/drizzle/migrations/"*.sql "$STAGE/drizzle/migrations/"
 cp "$ROOT/docs/comercial-v5/sql/"*.sql "$STAGE/docs/comercial-v5/sql/"
 cp "$ROOT/supabase/migrations/20260218151021_0eb14d7d-0894-4590-8523-d84d79ad50d1.sql" "$STAGE/supabase/migrations/"
 cp -R "$ROOT/supabase/functions/." "$STAGE/supabase/functions/"
 chmod -R a+rX "$STAGE"; chmod 777 "$STAGE"
 set +e
 runuser -u nobody -- env HOME=/tmp DENO_DIR="${DENO_DIR:-/tmp/v5ej-deno}" PATH="${PGBIN:-$(dirname "$(ls -d /nix/store/*-postgresql-1*/bin/initdb | head -1)")}:$PATH" bash "$STAGE/scripts/v5-ejecucion-pg-test/run.sh"
 RC=$?; rm -rf "$STAGE"; exit "$RC"
fi
D=$(mktemp -d /tmp/v5ej-pg-XXXXXX)
initdb -D "$D/data" -U postgres >/dev/null
pg_ctl -D "$D/data" -o "-k $D -p 55441 -c listen_addresses=''" -l "$D/server.log" start >/dev/null
trap 'pg_ctl -D "$D/data" stop -m fast >/dev/null; rm -rf "$D"' EXIT
export PGHOST="$D" PGPORT=55441 PGUSER=postgres PGDATABASE=postgres PGPASSWORD= PGSSLMODE=disable
unset PGSERVICE PGSERVICEFILE PGOPTIONS
q(){ psql -X -q -t -v ON_ERROR_STOP=1 "$@"; }
QA="$ROOT/scripts/qa-503-pg-test"; T="$ROOT/scripts/v5-ejecucion-pg-test"
q -f "$QA/00_baseline.sql"
python3 - "$ROOT" "$D/auth.sql" <<'PY'
from pathlib import Path
import sys
root=Path(sys.argv[1]); role=(root/'supabase/migrations/20260218151021_0eb14d7d-0894-4590-8523-d84d79ad50d1.sql').read_text()
a=role.index('CREATE OR REPLACE FUNCTION public.has_role');b=role.index('$$;',a)+3
staff=(root/'drizzle/migrations/0005_migration.sql').read_text().split('DO $$')[0]
Path(sys.argv[2]).write_text(role[a:b]+'\n'+staff)
PY
q -f "$D/auth.sql"
for f in 0017_comercial_v2_clasificacion 0021_comercial_v4_promociones 0022_comercial_v4_01_clasificacion_base 0026_comercial_v5_campanas_consentimiento 0027_comercial_v5_02_campanas_ejecucion 0028_comercial_v5_03_baja_consentimiento 0029_comercial_v5_04_autorizaciones_qa 0030_comercial_v5_05_normalizacion_telefonos 0031_comercial_v5_06_ventana_qa_exclusiva; do
 echo "Loading REAL numbered migration $f"; q -f "$ROOT/drizzle/migrations/$f.sql" >/dev/null
done
q -f "$QA/10_prepare.sql" >/dev/null 2>&1
q -f "$ROOT/docs/comercial-v5/sql/07_correccion_contexto_y_bloqueo.sql" >/dev/null
q -f "$ROOT/drizzle/migrations/0033_comercial_v5_baja_numero.sql" >/dev/null
# The change under test: the numbered migration once applied, otherwise its byte-identical source.
M=$(ls "$ROOT"/drizzle/migrations/*ejecucion_general*.sql 2>/dev/null | head -1 || true)
S="$ROOT/docs/comercial-v5/sql/09_ejecucion_general.sql"
if [ -n "$M" ]; then cmp "$M" "$S"; echo "Loading REAL numbered migration $(basename "$M")"; else M="$S"; echo "Loading pending migration source 09_ejecucion_general.sql"; fi
q -f "$M"
q -f "$T/10_setup.sql" >/dev/null
q -f "$T/20_tests.sql" >/dev/null

# Two sessions race for the lease of a fresh campaign: exactly one worker.
G="70000000-0000-4000-8000-000000000007"
q -c "SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000001'; SELECT public.t_campana('$G','CAMPANA CONCURRENCIA',public.t_ids(48,67)); SELECT public.transicion_campana_v5('$G',1,'en_ejecucion');" >/dev/null
L="SET ROLE service_role; INSERT INTO public.t_race SELECT 'lease',(public.iniciar_lote_v5('$G',gen_random_uuid(),240)->>'ok')::boolean;"
q -c "$L" & P1=$!; q -c "$L" & P2=$!; wait "$P1"; wait "$P2"
q -c "SELECT public.t_assert((SELECT count(*)=2 AND count(*) FILTER(WHERE ok)=1 FROM public.t_race WHERE k='lease'),'two simultaneous executions obtain exactly one worker');"
# Even if two processors ran, SKIP LOCKED hands out disjoint recipients.
q -c "CREATE TABLE public.t_claims(id uuid,worker text); GRANT ALL ON public.t_claims TO service_role;"
q -c "BEGIN; SET LOCAL ROLE service_role; INSERT INTO public.t_claims SELECT id,'w1' FROM public.reclamar_destinatarios_v5('$G',8); SELECT pg_sleep(2); COMMIT;" & P1=$!; sleep 0.5
q -c "SET ROLE service_role; INSERT INTO public.t_claims SELECT id,'w2' FROM public.reclamar_destinatarios_v5('$G',8);"
wait "$P1"
q -c "SELECT public.t_assert((SELECT count(*)=16 AND count(DISTINCT id)=16 AND count(DISTINCT worker)=2 FROM public.t_claims),'two processors never reserve the same recipient');"
# Two campaigns confirm the same person at the same instant: the frequency lock allows exactly one launch.
H1="81000000-0000-4000-8000-000000000008"; H2="82000000-0000-4000-8000-000000000009"
q -c "SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000001'; SELECT public.t_campana('$H1','CAMPANA CRUCE 1',ARRAY[public.t_cid(70)]); SELECT public.t_campana('$H2','CAMPANA CRUCE 2',ARRAY[public.t_cid(70)]); SELECT public.transicion_campana_v5('$H1',1,'en_ejecucion'); SELECT public.transicion_campana_v5('$H2',1,'en_ejecucion'); SET request.jwt.claim.sub=''; SET ROLE service_role; SELECT public.t_claim('$H1','h1'); SELECT public.t_claim('$H2','h2');" >/dev/null
q -c "SELECT public.t_assert((SELECT count(*)=2 FROM public.t_tok WHERE k IN ('h1','h2')),'both campaigns reserved the shared recipient before either confirmed');"
q -c "BEGIN; SET LOCAL ROLE service_role; INSERT INTO public.t_race SELECT 'cross',public.t_confirm('h1'); SELECT pg_sleep(2); COMMIT;" & P1=$!; sleep 0.5
q -c "SET ROLE service_role; INSERT INTO public.t_race SELECT 'cross',public.t_confirm('h2');"
wait "$P1"
q -c "SELECT public.t_assert((SELECT count(*)=2 AND count(*) FILTER(WHERE ok)=1 FROM public.t_race WHERE k='cross'),'the same person is launched by only one of two simultaneous campaigns'); SELECT public.t_assert(public.t_estado('$H2',70)='excluido:frecuencia','the losing campaign records the frequency exclusion');"
q -c "SELECT public.t_assert(NOT EXISTS(SELECT 1 FROM public.campana_destinatarios WHERE estado<>'excluido' GROUP BY campana_id,telefono HAVING count(*)>1),'no campaign holds the same number twice');"
# Real worker code against the same isolated database; only Kommo is simulated.
deno run --allow-env --allow-run --allow-read "$T/integration.ts"
echo 'V5 general execution isolated suite OK'
