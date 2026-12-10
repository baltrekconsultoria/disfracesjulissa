\set ON_ERROR_STOP on
SET application_name='qa_contencion_envio';
SET statement_timeout='10s';
\timing on
SET lock_timeout='1s';
DO $$ BEGIN
 BEGIN
  INSERT INTO public.kommo_envios(numero_contrato,tipo,cliente_id)
  VALUES ('QA-CONTENCION-AJENA','ACEPTADO','00000000-0000-4000-8000-000000000122');
  RAISE EXCEPTION 'Se esperaba timeout del lock';
 EXCEPTION WHEN lock_not_available THEN RAISE NOTICE 'Timeout de lock sintético observado como se esperaba'; END;
END $$;
SET lock_timeout=0;
INSERT INTO public.kommo_envios(numero_contrato,tipo,cliente_id)
VALUES ('QA-CONTENCION-AJENA','ACEPTADO','00000000-0000-4000-8000-000000000122'),
       ('QA-CONTENCION-AJENA-2','ACEPTADO','00000000-0000-4000-8000-000000000122'),
       ('QA-CONTENCION-AJENA-3','RECIBI','00000000-0000-4000-8000-000000000122');
