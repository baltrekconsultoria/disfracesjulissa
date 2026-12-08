\set ON_ERROR_STOP on
BEGIN;
INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000041','CLIENTE QA'),('00000000-0000-4000-8000-000000000042','SIN OPERACIONES QA');
INSERT INTO public.contratos(numero_contrato,cliente_id,cliente_nombre_snapshot,created_at) VALUES
('QA-S1','00000000-0000-4000-8000-000000000041','QA','2026-01-01T15:00:00Z'),
('QA-S2','00000000-0000-4000-8000-000000000041','QA','2026-01-05T15:00:00Z');
INSERT INTO public.disfraces(id,nombre) VALUES ('00000000-0000-4000-8000-000000000051','QA A'),('00000000-0000-4000-8000-000000000052','QA B'),('00000000-0000-4000-8000-000000000053','QA C');
INSERT INTO public.alquileres(disfraz_id,cliente_id,user_id,numero_contrato,total,estado) VALUES
('00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000001','QA-S1',100,'activo'),
('00000000-0000-4000-8000-000000000052','00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000001','QA-S1',100,'activo'),
('00000000-0000-4000-8000-000000000053','00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000001','QA-S2',300,'anulado');
INSERT INTO public.alquiler_pagos(numero_contrato,monto,created_at) VALUES ('QA-S1',40,'2026-01-01T15:00:00Z'),('QA-S1',10,'2026-01-02T15:00:00Z');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE x record; BEGIN
 SELECT * INTO x FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000041','2026-01-02');
 IF x.contratos_validos<>1 OR x.importe_contractual<>100 OR x.importe_pagado<>50 OR x.dias_desde_ultima<>1 THEN RAISE EXCEPTION 'Multidisfraz/pagos/fecha incorrecto: %',row_to_json(x); END IF;
 SELECT * INTO x FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000041','2026-01-10');
 IF x.contratos_validos<>1 OR x.importe_contractual<>100 THEN RAISE EXCEPTION 'Anulación incorrecta'; END IF;
 SELECT * INTO x FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000042','2026-01-10');
 IF x.contratos_validos<>0 OR x.ultima_operacion IS NOT NULL OR x.importe_pagado<>0 THEN RAISE EXCEPTION 'Cliente sin operaciones incorrecto'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 BEGIN PERFORM * FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000041','2026-01-10'); RAISE EXCEPTION 'Acceso no autorizado';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
