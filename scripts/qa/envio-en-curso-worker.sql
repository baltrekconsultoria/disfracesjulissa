\set ON_ERROR_STOP on
SET application_name='qa_envio_en_curso';
UPDATE public.kommo_envios SET estado='procesando' WHERE numero_contrato='QA-ENVIO-EN-CURSO';
-- Represents time outside a DB transaction; it makes no network request.
SELECT pg_sleep(5);
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.kommo_envios WHERE numero_contrato='QA-ENVIO-EN-CURSO') THEN
  RAISE EXCEPTION 'El escenario no reprodujo la pérdida del registro de envío';
 END IF;
 RAISE NOTICE 'DIAGNOSTICO: el registro procesando desapareció mientras el trabajador simulado seguía activo';
END $$;
