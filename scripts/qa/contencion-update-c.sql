\set ON_ERROR_STOP on
SET application_name='qa_contencion_update';
SET statement_timeout='10s';
\timing on
UPDATE public.kommo_envios SET estado='error' WHERE numero_contrato='QA-CONTENCION-UPDATE';
