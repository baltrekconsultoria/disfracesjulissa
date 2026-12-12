#!/usr/bin/env bash
# Docker contains PostgreSQL with no network and no published ports; Kommo is simulated.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
D=$(mktemp -d /tmp/qa503-pg-XXXXXX)
name="v5-qa-${GITHUB_RUN_ID:-local}-$$"
cleanup(){ docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$D"; }
trap cleanup EXIT
docker pull postgres:16
docker run -d --name "$name" --network none -e POSTGRES_PASSWORD=synthetic-only postgres:16 -c listen_addresses='' >/dev/null
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none
test "$(docker inspect -f '{{len .HostConfig.PortBindings}}' "$name")" = 0
for _ in $(seq 1 120); do
 if docker logs "$name" 2>&1 | grep -q "PostgreSQL init process complete" && docker exec "$name" pg_isready -U postgres -d postgres >/dev/null 2>&1; then break; fi
 sleep 1
done
docker logs "$name" 2>&1 | grep -q "PostgreSQL init process complete"
docker exec "$name" pg_isready -U postgres -d postgres
mkdir -p "$D/bin"
cat > "$D/bin/psql" <<'WRAPPER'
#!/usr/bin/env bash
set -euo pipefail
args=()
file=''
while (($#)); do
 if [[ "$1" == -f ]]; then file="$2"; shift 2; else args+=("$1"); shift; fi
done
if [[ -n "$file" ]]; then
 exec docker exec -i "$QA503_CONTAINER" psql -U postgres -d postgres "${args[@]}" < "$file"
else
 exec docker exec -i "$QA503_CONTAINER" psql -U postgres -d postgres "${args[@]}"
fi
WRAPPER
chmod 755 "$D/bin/psql"
export QA503_CONTAINER="$name" PATH="$D/bin:$PATH"
# PGHOST is a harness guard; psql accesses the networkless container through docker exec.
export PGHOST="$D" PGPORT=55439 PGUSER=postgres PGDATABASE=postgres PGPASSWORD= PGSSLMODE=disable
unset PGSERVICE PGSERVICEFILE PGOPTIONS
q(){ psql -X -q -v ON_ERROR_STOP=1 "$@"; }
q -f "$ROOT/scripts/qa-503-pg-test/00_baseline.sql"
# Load exact real auth-helper bodies, not role-test substitutes.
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
 echo "Loading REAL numbered migration $f"; q -f "$ROOT/drizzle/migrations/$f.sql"
done
q -f "$ROOT/scripts/qa-503-pg-test/10_prepare.sql"
q -f "$ROOT/docs/comercial-v5/sql/07_correccion_contexto_y_bloqueo.sql"
q -f "$ROOT/drizzle/migrations/0033_comercial_v5_baja_numero.sql"
q -f "$ROOT/scripts/qa-503-pg-test/20_regression.sql"
W=$(q -t -c 'SELECT id FROM t_windows' | tr -d '[:space:]')
# Competing fresh service sessions: gate grants one worker, only that worker consumes.
C="SET request.jwt.claim.sub=''; SET ROLE service_role; SELECT race_qa('$W');"
q -c "$C" & P1=$!
q -c "$C" & P2=$!
wait "$P1"; wait "$P2"
q -c "SELECT t_assert((SELECT count(*)=2 AND count(*) FILTER(WHERE ok)=1 FROM t_race),'two service sessions authorize one worker'); SELECT t_assert((SELECT intentos=1 FROM campana_destinatarios),'concurrent consumption increments once');"
q -f "$ROOT/scripts/qa-503-pg-test/30_uncertain.sql"
q -f "$ROOT/scripts/qa-503-pg-test/40_baja_minima.sql"
# Execute the actual function flow against the same isolated database, with Kommo alone simulated.
q -c "SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000001'; UPDATE campanas SET estado='aprobada'; DELETE FROM app_internal_config WHERE key='campanas_envio_habilitado';"
deno run --allow-env --allow-run --allow-read "$ROOT/scripts/qa-503-pg-test/integration.ts"
# A BAJA and a subsequent QA registration contend on the existing singleton lock.
# Poll the lock from independent sessions; no remote network, scheduler or real contact.
q <<'SQL'
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
INSERT INTO public.clientes(id,nombre,activo,dni,telefono,kommo_contact_id)
 VALUES ('b0000000-0000-4000-8000-000000000001','QA CARRERA',true,'QA-RACE','900000008',99000008);
SELECT public.guardar_campana_v5('b0000000-0000-4000-8000-000000000002',jsonb_build_object('nombre','QA CARRERA','objetivo','QA','descripcion','','segmentos','[]'::jsonb,'meses','[]'::jsonb,'mensaje','','plantilla','','desde',current_date::text,'hasta',(current_date+1)::text,'programacion','','estado','borrador'),NULL);
CREATE TABLE public.t_intentos_antes_baja AS SELECT id,intentos,estado FROM public.campana_destinatarios;
SQL
q <<'SQL' &
BEGIN;
SET LOCAL request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
SELECT public.registrar_baja_administrativa_v5('QA-CARRERA-BAJA','900000008',NULL,now(),'EVIDENCIA SINTETICA');
SELECT pg_sleep(5);
COMMIT;
SQL
BAJA_PID=$!
LOCKED=0
for _ in $(seq 1 40); do
 if [ "$(q -t -c "SELECT pg_try_advisory_lock(hashtextextended('campana_qa_singleton',48))" | tr -d '[:space:]')" = f ]; then LOCKED=1; break; fi
 sleep 0.1
done
test "$LOCKED" = 1
q <<'SQL'
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
SELECT public.t_reject($q$SELECT public.registrar_autorizacion_qa_v5('b0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000002',1,99000008,'+51900000008','EVIDENCIA SINTETICA',now()-interval '1 minute',now()+interval '1 hour')$q$,'concurrent registration waits and rejects BAJA','QA_BAJA_VIGENTE');
SELECT public.t_assert(NOT EXISTS(SELECT 1 FROM public.campana_qa_autorizaciones WHERE cliente_id='b0000000-0000-4000-8000-000000000001'),'no QA authorization created in race');
SELECT public.t_assert(NOT EXISTS(SELECT 1 FROM public.campana_destinatarios d JOIN public.t_intentos_antes_baja a USING(id) WHERE (d.intentos,d.estado) IS DISTINCT FROM (a.intentos,a.estado)),'race leaves all attempts unchanged');
SQL
wait "$BAJA_PID"
echo 'QA503 REAL SQL isolated suite OK' 
