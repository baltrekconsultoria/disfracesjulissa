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
INSERT INTO public.alquiler_pagos(numero_contrato,monto,created_at) VALUES ('QA-S1',40.10,'2026-01-01T15:00:00Z'),('QA-S1',9.90,'2026-01-02T15:00:00Z');
INSERT INTO public.alquiler_pagos(numero_contrato,monto,created_at,anulado_at) VALUES ('QA-S1',99.99,'2026-01-01T15:00:00Z','2026-01-03T15:00:00Z');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE x record; BEGIN
 SELECT * INTO x FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000041','2026-01-02');
 IF pg_typeof(x.importe_pagado)::text <> 'text' OR pg_typeof(x.importe_contractual)::text <> 'text' THEN RAISE EXCEPTION 'Importes no enviados como texto exacto'; END IF;
 IF x.contratos_validos<>1 OR x.importe_contractual::numeric<>100 OR x.importe_pagado::numeric<>50 OR x.dias_desde_ultima<>1 THEN RAISE EXCEPTION 'Multidisfraz/pagos/fecha incorrecto: %',row_to_json(x); END IF;
 SELECT * INTO x FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000041','2026-01-10');
 IF x.contratos_validos<>1 OR x.importe_contractual::numeric<>100 THEN RAISE EXCEPTION 'Anulación incorrecta'; END IF;
 SELECT * INTO x FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000042','2026-01-10');
 IF x.contratos_validos<>0 OR x.ultima_operacion IS NOT NULL OR x.importe_pagado::numeric<>0 THEN RAISE EXCEPTION 'Cliente sin operaciones incorrecto'; END IF;
END $$;
RESET ROLE;
-- Divergent totals must never be silently summed or treated as a known amount.
UPDATE public.alquileres SET total=100.01 WHERE disfraz_id='00000000-0000-4000-8000-000000000052';
SET LOCAL ROLE authenticated;
DO $$ DECLARE x record; BEGIN
 SELECT * INTO x FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000041','2026-01-10');
 IF x.importe_contractual::numeric IS NOT NULL OR x.contratos_con_importe_incierto<>1 OR x.importe_pagado::numeric<>50 THEN RAISE EXCEPTION 'Total incierto o pago anulado incorrecto'; END IF;
END $$;
RESET ROLE;
UPDATE public.alquileres SET estado='anulado' WHERE disfraz_id='00000000-0000-4000-8000-000000000052';
SET LOCAL ROLE authenticated;
DO $$ DECLARE x record; BEGIN
 SELECT * INTO x FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000041','2026-01-10');
 IF x.contratos_validos<>0 OR x.importe_pagado::numeric<>0 THEN RAISE EXCEPTION 'Estado mixto contado'; END IF;
END $$;
-- EXPLAIN of the actual RPC at a small volume, then a larger synthetic workload.
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000041','2026-12-31');
EXPLAIN (ANALYZE, BUFFERS) SELECT c.numero_contrato FROM public.contratos c JOIN public.alquileres a ON a.numero_contrato=c.numero_contrato WHERE c.cliente_id='00000000-0000-4000-8000-000000000041';
RESET ROLE;
INSERT INTO public.contratos(numero_contrato,cliente_id,cliente_nombre_snapshot)
SELECT 'QA-PERF-'||n,'00000000-0000-4000-8000-000000000041','QA' FROM generate_series(1,1000) n;
SET LOCAL ROLE authenticated;
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000041','2026-12-31');
EXPLAIN (ANALYZE, BUFFERS) SELECT c.numero_contrato FROM public.contratos c JOIN public.alquileres a ON a.numero_contrato=c.numero_contrato WHERE c.cliente_id='00000000-0000-4000-8000-000000000041';
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 BEGIN PERFORM * FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000041','2026-01-10'); RAISE EXCEPTION 'Acceso no autorizado';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
