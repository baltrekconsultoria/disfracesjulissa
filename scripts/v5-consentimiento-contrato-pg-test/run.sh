#!/usr/bin/env bash
# Comercial V5 — consentimiento comercial en la aceptación firmada del contrato.
# Ephemeral PostgreSQL in /tmp with the REAL numbered migrations. Never inherits the live database connection.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [ "$(id -u)" = 0 ]; then
 STAGE=$(mktemp -d /tmp/v5cc-source-XXXXXX)
 mkdir -p "$STAGE/scripts" "$STAGE/drizzle/migrations" "$STAGE/docs/comercial-v5/sql" "$STAGE/supabase/migrations"
 cp -R "$ROOT/scripts/qa-503-pg-test" "$ROOT/scripts/v5-consentimiento-contrato-pg-test" "$STAGE/scripts/"
 cp "$ROOT/drizzle/migrations/"*.sql "$STAGE/drizzle/migrations/"
 cp "$ROOT/docs/comercial-v5/sql/"*.sql "$STAGE/docs/comercial-v5/sql/"
 cp "$ROOT/supabase/migrations/20260218151021_0eb14d7d-0894-4590-8523-d84d79ad50d1.sql" "$STAGE/supabase/migrations/"
 chmod -R a+rX "$STAGE"; chmod 777 "$STAGE"
 set +e
 runuser -u nobody -- env HOME=/tmp PATH="${PGBIN:-$(dirname "$(ls -d /nix/store/*-postgresql-1*/bin/initdb | head -1)")}:$PATH" bash "$STAGE/scripts/v5-consentimiento-contrato-pg-test/run.sh"
 RC=$?; rm -rf "$STAGE"; exit "$RC"
fi
D=$(mktemp -d /tmp/v5cc-pg-XXXXXX)
initdb -D "$D/data" -U postgres >/dev/null
pg_ctl -D "$D/data" -o "-k $D -p 55442 -c listen_addresses=''" -l "$D/server.log" start >/dev/null
trap 'pg_ctl -D "$D/data" stop -m fast >/dev/null; rm -rf "$D"' EXIT
export PGHOST="$D" PGPORT=55442 PGUSER=postgres PGDATABASE=postgres PGPASSWORD= PGSSLMODE=disable
unset PGSERVICE PGSERVICEFILE PGOPTIONS
q(){ psql -X -q -t -v ON_ERROR_STOP=1 "$@"; }
QA="$ROOT/scripts/qa-503-pg-test"; T="$ROOT/scripts/v5-consentimiento-contrato-pg-test"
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
for f in 0033_comercial_v5_baja_numero 0038_comercial_v5_09_ejecucion_general; do
 echo "Loading REAL numbered migration $f"; q -f "$ROOT/drizzle/migrations/$f.sql" >/dev/null
done
# Columns of the real schema that the reduced baseline omits (names and types as in production).
q -f "$T/05_columnas.sql"
# The change under test: the numbered migration once applied, otherwise its byte-identical source.
M=$(ls "$ROOT"/drizzle/migrations/*consentimiento_contrato*.sql 2>/dev/null | head -1 || true)
S="$ROOT/docs/comercial-v5/sql/10_consentimiento_contrato.sql"
if [ -n "$M" ]; then cmp "$M" "$S"; echo "Loading REAL numbered migration $(basename "$M")"; else M="$S"; echo "Loading pending migration source 10_consentimiento_contrato.sql"; fi
q -f "$M"
q -f "$T/10_setup.sql" >/dev/null
OUT="$D/out.log"
run(){ if ! q "$@" >>"$OUT" 2>&1; then cat "$OUT"; echo 'SUITE FAILED'; exit 1; fi; }
run -f "$T/20_tests.sql"
# Recarga / doble clic: two sessions register the same signed contract at the same instant.
q -c "SELECT public.t_contrato('RACE-1',public.t_cid(30),'00000000-0000-0000-0000-000000000002',interval '1 minute');" >/dev/null
R="INSERT INTO public.t_race SELECT public.t_reg('00000000-0000-0000-0000-000000000002','RACE-1')->>'repetido';"
q -c "$R" & P1=$!; q -c "$R" & P2=$!; wait "$P1"; wait "$P2"
run -c "SELECT public.t_assert((SELECT count(*)=2 AND count(*) FILTER(WHERE v='false')=1 AND count(*) FILTER(WHERE v='true')=1 FROM public.t_race),'two simultaneous registrations: one creates, the other reads the same record');
SELECT public.t_assert((SELECT count(*)=1 FROM public.consentimientos_promocionales WHERE cliente_id=public.t_cid(30)) AND (SELECT count(*)=1 FROM public.consentimiento_contrato_aceptaciones WHERE numero_contrato='RACE-1'),'simultaneous registrations leave exactly one consent and one acceptance');"
if grep -qE 'FAIL|ERROR' "$OUT"; then cat "$OUT"; echo 'SUITE FAILED'; exit 1; fi
sed -E 's/^psql:[^ ]+ NOTICE:  //; s/^NOTICE:  //' "$OUT" | grep '^PASS'
echo "$(grep -c 'PASS' "$OUT") checks passed"
echo 'V5 contract consent isolated suite OK'
