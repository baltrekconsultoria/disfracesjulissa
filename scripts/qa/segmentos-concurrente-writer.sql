\set ON_ERROR_STOP on
SET application_name='qa_segment_writer';
BEGIN;
INSERT INTO public.alquiler_pagos(numero_contrato,monto) VALUES ('QA-CONC',0.10);
SELECT pg_sleep(3);
COMMIT;
