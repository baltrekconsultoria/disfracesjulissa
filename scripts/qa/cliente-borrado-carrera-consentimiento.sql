\set ON_ERROR_STOP on
SET application_name='qa_consentimiento_writer';
BEGIN;
INSERT INTO public.cliente_consentimiento_comercial(id,cliente_id,estado,version,origen,registrado_por) VALUES ('00000000-0000-4000-8000-000000000086','00000000-0000-4000-8000-000000000083','aceptado','qa','qa','00000000-0000-4000-8000-000000000001');
SELECT pg_sleep(3);
COMMIT;
