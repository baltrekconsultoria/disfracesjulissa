\set ON_ERROR_STOP on
BEGIN;
INSERT INTO public.clientes(id,nombre) VALUES
('00000000-0000-4000-8000-000000000071','QA BORRADO'),
('00000000-0000-4000-8000-000000000072','QA CONSENTIMIENTO'),
('00000000-0000-4000-8000-000000000073','QA OTRO'),
('00000000-0000-4000-8000-000000000075','QA ACTIVO');
INSERT INTO public.contratos(numero_contrato,cliente_id,cliente_nombre_snapshot) VALUES
('QA-DEL1','00000000-0000-4000-8000-000000000071','QA'),
('QA-DEL2','00000000-0000-4000-8000-000000000072','QA'),
('QA-DEL3','00000000-0000-4000-8000-000000000073','QA'),
('QA-ACTIVO','00000000-0000-4000-8000-000000000075','QA');
INSERT INTO public.disfraces(id,nombre) VALUES ('00000000-0000-4000-8000-000000000076','QA ACTIVO');
INSERT INTO public.alquileres(disfraz_id,cliente_id,user_id,numero_contrato,estado) VALUES
('00000000-0000-4000-8000-000000000076','00000000-0000-4000-8000-000000000075','00000000-0000-4000-8000-000000000001','QA-ACTIVO','activo');
INSERT INTO public.alquiler_pagos(numero_contrato,monto) VALUES ('QA-DEL1',30),('QA-DEL2',40),('QA-DEL3',50);
INSERT INTO public.cliente_consentimiento_comercial(id,cliente_id,estado,version,origen,registrado_por) VALUES
('00000000-0000-4000-8000-000000000074','00000000-0000-4000-8000-000000000072','aceptado','qa','qa','00000000-0000-4000-8000-000000000001');
-- Simulates previous independent requests: first delete succeeds, final client delete fails.
DELETE FROM public.alquiler_pagos WHERE numero_contrato='QA-DEL2';
DELETE FROM public.contratos WHERE numero_contrato='QA-DEL2';
DO $$ DECLARE constraint_name text; BEGIN
 BEGIN DELETE FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000072';
 EXCEPTION WHEN foreign_key_violation THEN
  GET STACKED DIAGNOSTICS constraint_name = CONSTRAINT_NAME;
  IF constraint_name <> 'cliente_consentimiento_comercial_cliente_id_fkey' THEN RAISE; END IF;
 END;
 IF EXISTS (SELECT 1 FROM public.alquiler_pagos WHERE numero_contrato='QA-DEL2') OR NOT EXISTS (SELECT 1 FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000072') THEN RAISE EXCEPTION 'Reproducción de fallo parcial no observada'; END IF;
END $$;
INSERT INTO public.contratos(numero_contrato,cliente_id,cliente_nombre_snapshot) VALUES ('QA-DEL2','00000000-0000-4000-8000-000000000072','QA');
INSERT INTO public.alquiler_pagos(numero_contrato,monto) VALUES ('QA-DEL2',40);
CREATE FUNCTION pg_temp.qa_forzar_error() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fallo sintético'; END $$;
CREATE TRIGGER qa_error BEFORE DELETE ON public.contratos FOR EACH ROW EXECUTE FUNCTION pg_temp.qa_forzar_error();
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000072','hard');
 IF r->>'code'<>'consent_restricted' THEN RAISE EXCEPTION 'No bloqueó consentimiento'; END IF;
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000075','hard');
 IF r->>'code'<>'active_rentals' THEN RAISE EXCEPTION 'No bloqueó alquiler activo'; END IF;
 BEGIN
  PERFORM public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000071','hard');
  RAISE EXCEPTION 'Fallo intermedio no ocurrió';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'fallo sintético' THEN RAISE; END IF; END;
 IF NOT EXISTS (SELECT 1 FROM public.alquiler_pagos WHERE numero_contrato='QA-DEL1') THEN RAISE EXCEPTION 'Rollback no restauró pago'; END IF;
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000072','archive');
 IF r->>'success'<>'true' THEN RAISE EXCEPTION 'Archivado falló'; END IF;
END $$;
RESET ROLE;
DROP TRIGGER qa_error ON public.contratos;
INSERT INTO public.kommo_envios(numero_contrato,tipo,cliente_id) VALUES ('QA-DEL1','ACEPTADO','00000000-0000-4000-8000-000000000073');
SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb; BEGIN
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000071','hard');
 IF r->>'code'<>'shared_contract' THEN RAISE EXCEPTION 'No bloqueó envío de otro cliente'; END IF;
END $$;
RESET ROLE;
DELETE FROM public.kommo_envios WHERE numero_contrato='QA-DEL1';
SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb; BEGIN
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000071','hard');
 IF r->>'success'<>'true' OR (r->'resumen'->>'pagos')::int<>1 THEN RAISE EXCEPTION 'Borrado elegible incorrecto'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.alquiler_pagos WHERE numero_contrato='QA-DEL3') OR NOT EXISTS (SELECT 1 FROM public.contratos WHERE numero_contrato='QA-DEL3') OR NOT EXISTS (SELECT 1 FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000073') THEN RAISE EXCEPTION 'Datos ajenos afectados'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000012',true);
DO $$ BEGIN
 BEGIN PERFORM public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000073','hard'); RAISE EXCEPTION 'Falta autorización';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
