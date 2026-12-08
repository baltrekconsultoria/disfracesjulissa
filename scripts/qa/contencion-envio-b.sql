\set ON_ERROR_STOP on
SET application_name='qa_contencion_envio';
SET statement_timeout='10s';
\timing on
INSERT INTO public.kommo_envios(numero_contrato,tipo,cliente_id)
VALUES ('QA-CONTENCION-AJENA','ACEPTADO','00000000-0000-4000-8000-000000000122');
