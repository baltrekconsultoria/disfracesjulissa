\set ON_ERROR_STOP on
SET application_name='qa_alquiler_writer';
BEGIN;
INSERT INTO public.alquileres(disfraz_id,cliente_id,user_id,numero_contrato,estado) VALUES ('00000000-0000-4000-8000-000000000085','00000000-0000-4000-8000-000000000084','00000000-0000-4000-8000-000000000001','QA-RENT-RACE','activo');
SELECT pg_sleep(3);
COMMIT;
