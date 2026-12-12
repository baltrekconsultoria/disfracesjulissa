#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [ "$(id -u)" = 0 ]; then
 deno check "$ROOT/supabase/functions/kommo-campana-manual/index.ts"
 STAGE=$(mktemp -d /tmp/qa503-source-XXXXXX)
 mkdir -p "$STAGE/scripts/qa-503-pg-test" "$STAGE/drizzle/migrations" "$STAGE/docs/comercial-v5/sql" "$STAGE/supabase/migrations" "$STAGE/supabase/functions"
 cp "$ROOT/scripts/qa-503-pg-test/"* "$STAGE/scripts/qa-503-pg-test/"
 cp "$ROOT/drizzle/migrations/"*.sql "$STAGE/drizzle/migrations/"
 cp "$ROOT/docs/comercial-v5/sql/07_correccion_contexto_y_bloqueo.sql" "$STAGE/docs/comercial-v5/sql/"
 cp "$ROOT/supabase/migrations/20260218151021_0eb14d7d-0894-4590-8523-d84d79ad50d1.sql" "$STAGE/supabase/migrations/"
 cp -R "$ROOT/supabase/functions/." "$STAGE/supabase/functions/"
 chmod -R a+rX "$STAGE"; chmod 777 "$STAGE"
 set +e
 runuser -u nobody -- env PATH="${PGBIN}:$PATH" bash "$STAGE/scripts/qa-503-pg-test/run.sh"
 RC=$?; rm -rf "$STAGE"; exit "$RC"
fi
D=$(mktemp -d /tmp/qa503-pg-XXXXXX)
initdb -D "$D/data" -U postgres >/dev/null
pg_ctl -D "$D/data" -o "-k $D -p 55439 -c listen_addresses=''" -l "$D/server.log" start >/dev/null
trap 'pg_ctl -D "$D/data" stop -m fast >/dev/null; rm -rf "$D"' EXIT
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
echo 'QA503 REAL SQL isolated suite OK' 
