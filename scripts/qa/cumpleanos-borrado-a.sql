\set ON_ERROR_STOP on
SET application_name='qa_cumple_borrado';
BEGIN;
DELETE FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000134';
SELECT pg_sleep(3);
COMMIT;
