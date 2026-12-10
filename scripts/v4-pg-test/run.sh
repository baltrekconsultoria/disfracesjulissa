#!/usr/bin/env bash
# PostgreSQL aislado y efímero en /tmp: carga el esquema sintético, la parte 2 preparada y las pruebas.
set -euo pipefail
if [ "$(id -u)" = 0 ]; then cp -r "$(dirname "$0")" /tmp/v4src; mkdir -p /tmp/v4src/docs; cp "$(dirname "$0")/../../docs/comercial-v4/sql/02_contrato_transaccional.sql" /tmp/v4src/; chmod -R a+rX /tmp/v4src; exec runuser -u nobody -- env PATH="${PGBIN:-/nix/store/zbbgwsv05pba938h8fkmwy13q8vnvgxk-postgresql-16.16/bin}:$PATH" V4SQL=/tmp/v4src/02_contrato_transaccional.sql bash /tmp/v4src/run.sh; fi
D=/tmp/v4pg-$$; rm -rf $D; mkdir -p $D
initdb -D $D/data -U postgres >/dev/null
pg_ctl -D $D/data -o "-k $D -p 55432 -c listen_addresses=''" -l $D/log start >/dev/null
trap 'pg_ctl -D $D/data stop -m fast >/dev/null' EXIT
export PGHOST=$D PGPORT=55432 PGUSER=postgres PGDATABASE=postgres PGPASSWORD= PGSSLMODE=disable
H=$(dirname "$0")
q(){ psql -X -q -v ON_ERROR_STOP=1 "$@"; }
q -f $H/00_stub.sql; q -f $H/01_promociones.sql; q -f ${V4SQL:-$H/../../docs/comercial-v4/sql/02_contrato_transaccional.sql}
q -f $H/10_seed.sql
q -f $H/20_tests.sql
# Concurrencia real: dos sesiones intentan el mismo beneficio a la vez.
q -c "SET test.uid='00000000-0000-0000-0000-0000000000a1'; BEGIN; SELECT public.crear_contrato_transaccional('10000000-0000-0000-0000-00000000c001', public.t_payload('d0000000-0000-0000-0000-0000000000c1', 200), public.t_promo(200)); SELECT pg_sleep(2); COMMIT;" > $D/a.out 2>&1 &
sleep 0.5
set +e; q -c "SET test.uid='00000000-0000-0000-0000-0000000000a2'; SELECT public.crear_contrato_transaccional('10000000-0000-0000-0000-00000000c002', public.t_payload('d0000000-0000-0000-0000-0000000000c2', 200), public.t_promo(200));" > $D/b.out 2>&1; RB=$?; set -e
wait
echo "Sesión A:"; cat $D/a.out | tail -2; echo "Sesión B (exit $RB):"; grep -o 'PROMOCION_NO_ELEGIBLE\|DETAIL:.*' $D/b.out
q -tAc "SELECT CASE WHEN count(*)=1 THEN 'OK concurrencia: un único uso registrado' ELSE 'FALLO concurrencia: '||count(*) END FROM public.promocion_usos WHERE cliente_id='c0000000-0000-0000-0000-0000000000c9'"
test $RB -ne 0
