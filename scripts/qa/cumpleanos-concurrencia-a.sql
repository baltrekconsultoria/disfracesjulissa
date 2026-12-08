\set ON_ERROR_STOP on
SET application_name='qa_cumpleanos_a';
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
UPDATE public.cliente_cumpleanos SET dia=2,actualizado_por=auth.uid() WHERE cliente_id='00000000-0000-4000-8000-000000000061' AND revision=1;
SELECT pg_sleep(3);
COMMIT;
