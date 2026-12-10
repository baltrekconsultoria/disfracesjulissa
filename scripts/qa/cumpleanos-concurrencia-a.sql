\set ON_ERROR_STOP on
SET application_name='qa_cumpleanos_a';
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
SELECT public.guardar_cumpleanos_revision('00000000-0000-4000-8000-000000000061',2,1,1);
SELECT pg_sleep(3);
COMMIT;
