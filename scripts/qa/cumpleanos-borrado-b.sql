\set ON_ERROR_STOP on
SET statement_timeout='10s';
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 BEGIN
  PERFORM public.guardar_cumpleanos_revision('00000000-0000-4000-8000-000000000134',29,2,NULL);
  RAISE EXCEPTION 'No se esperaba guardar cumpleaños de cliente eliminado';
 EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'Guardado rechazado tras borrado concurrente'; END;
END $$;
ROLLBACK;
