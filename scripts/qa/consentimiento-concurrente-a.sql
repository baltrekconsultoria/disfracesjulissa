\set ON_ERROR_STOP on
SET application_name='qa_consent_v1';
BEGIN; SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
SELECT public.registrar_consentimiento_qa('00000000-0000-4000-8000-000000000112','00000000-0000-4000-8000-000000000111','qa','qa','aceptado','v1','qa','qa');
SELECT pg_sleep(3);
COMMIT;
