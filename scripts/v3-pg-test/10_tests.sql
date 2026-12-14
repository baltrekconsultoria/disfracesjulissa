\set ON_ERROR_STOP on
SET ROLE postgres;
-- Una histórica, dos nuevas del mismo contacto y exclusiones actuales de elegibilidad.
INSERT INTO public.clientes(id,nombre,kommo_contact_id) VALUES
 ('10000000-0000-4000-8000-000000000001','HISTORICA',77698459),
 ('10000000-0000-4000-8000-000000000002','QA UNO',77698459),
 ('10000000-0000-4000-8000-000000000003','QA DOS MISMO CONTACTO',77698459),
 ('10000000-0000-4000-8000-000000000004','CON CUMPLE',77),
 ('10000000-0000-4000-8000-000000000005','LEAD USADO',78),
 ('10000000-0000-4000-8000-000000000006','SOLICITUD ABIERTA',79),
 ('10000000-0000-4000-8000-000000000007','CARRERA CREACION',80),
 ('10000000-0000-4000-8000-000000000008','CARRERA CLAIM',81),
 ('10000000-0000-4000-8000-000000000009','RECUPERACION EXACTA',82),
 ('10000000-0000-4000-8000-000000000010','RECONCILIACION FENCE',83),
 ('10000000-0000-4000-8000-000000000011','CARRERA RECONCILIACION',84);
INSERT INTO public.contratos(numero_contrato,cliente_id) SELECT 'C-'||right(id::text,12),id FROM public.clientes;
INSERT INTO public.alquileres(numero_contrato,cliente_id,kommo_lead_id) SELECT ct.numero_contrato,ct.cliente_id,900+row_number() OVER() FROM public.contratos ct;
INSERT INTO public.kommo_devolucion_outbox(id,numero_contrato,kommo_lead_id,recepcion_final_at,estado)
SELECT ('a0000000-0000-4000-8000-'||lpad((row_number() OVER())::text,12,'0'))::uuid,ct.numero_contrato,a.kommo_lead_id,
 CASE ct.cliente_id::text
  WHEN '10000000-0000-4000-8000-000000000001' THEN timestamptz '2026-12-01 00:00:00+00'
  WHEN '10000000-0000-4000-8000-000000000002' THEN timestamptz '2026-12-13 01:00:00+00'
  WHEN '10000000-0000-4000-8000-000000000003' THEN timestamptz '2026-12-13 02:00:00+00'
  ELSE timestamptz '2026-12-13 03:00:00+00' END,
 CASE
  WHEN ct.cliente_id::text='10000000-0000-4000-8000-000000000008' THEN 'pendiente'
  WHEN ct.cliente_id::text='10000000-0000-4000-8000-000000000009' THEN 'procesando'
  WHEN ct.cliente_id::text IN ('10000000-0000-4000-8000-000000000010','10000000-0000-4000-8000-000000000011') THEN 'verificacion_pendiente'
  ELSE 'etapa_confirmada' END
FROM public.contratos ct JOIN public.alquileres a ON a.numero_contrato=ct.numero_contrato;

SELECT public.t_assert((SELECT count(*)=0 FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z','a0000000-0000-4000-8000-000000000001')),'historical exact outbox is excluded');
SELECT public.t_assert((SELECT id='a0000000-0000-4000-8000-000000000002' FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z')),'permanent selection picks first new eligible');
SELECT public.t_assert((SELECT id='a0000000-0000-4000-8000-000000000003' FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z','a0000000-0000-4000-8000-000000000003')),'QA exact outbox wins even with same contact and earlier sibling');
SELECT public.t_assert((SELECT id='a0000000-0000-4000-8000-000000000002' FROM public.cumpleanos_devolucion_siguiente('2026-12-13T01:00:00Z')),'exact cutoff instant is eligible');

INSERT INTO public.cliente_cumpleanos(cliente_id,dia,mes,actualizado_por) VALUES ('10000000-0000-4000-8000-000000000004',15,8,'00000000-0000-4000-8000-000000000001');
INSERT INTO public.cumpleanos_solicitudes(cliente_id,kommo_contact_id,kommo_lead_id,estado,creado_por,vence_at,bot_iniciado_at)
SELECT '10000000-0000-4000-8000-000000000005',78,a.kommo_lead_id,'rechazada','00000000-0000-4000-8000-000000000001',now()+interval '1 day',now() FROM public.alquileres a WHERE a.cliente_id='10000000-0000-4000-8000-000000000005';
INSERT INTO public.cumpleanos_solicitudes(cliente_id,kommo_contact_id,kommo_lead_id,estado,creado_por,vence_at)
VALUES ('10000000-0000-4000-8000-000000000006',79,99999,'bot_iniciado','00000000-0000-4000-8000-000000000001',now()+interval '1 day');

-- Más de 50 devoluciones ya consumidas no pueden ocultar una nueva elegible.
WITH n AS (SELECT generate_series(1,55) i), c AS (
 INSERT INTO public.clientes(id,nombre,kommo_contact_id) SELECT ('20000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'USADA '||i,1000+i FROM n RETURNING id,kommo_contact_id
), ct AS (
 INSERT INTO public.contratos(numero_contrato,cliente_id) SELECT 'USED-'||right(id::text,12),id FROM c RETURNING numero_contrato,cliente_id
), a AS (
 INSERT INTO public.alquileres(numero_contrato,cliente_id,kommo_lead_id) SELECT numero_contrato,cliente_id,3000+row_number() OVER() FROM ct RETURNING numero_contrato,kommo_lead_id
), o AS (
 INSERT INTO public.kommo_devolucion_outbox(id,numero_contrato,kommo_lead_id,recepcion_final_at,estado)
 SELECT ('b0000000-0000-4000-8000-'||lpad((row_number() OVER())::text,12,'0'))::uuid,ct.numero_contrato,a.kommo_lead_id,'2026-12-13T00:30:00Z','etapa_confirmada' FROM ct JOIN a USING(numero_contrato) RETURNING id,numero_contrato
)
INSERT INTO public.cumpleanos_solicitudes(cliente_id,kommo_contact_id,kommo_lead_id,outbox_id,origen,estado,creado_por,vence_at,bot_iniciado_at)
SELECT ct.cliente_id,c.kommo_contact_id,a.kommo_lead_id,o.id,'devolucion','confirmada','00000000-0000-4000-8000-000000000001',now()+interval '1 day',now()
FROM o JOIN ct ON ct.numero_contrato=o.numero_contrato JOIN c ON c.id=ct.cliente_id JOIN a ON a.numero_contrato=ct.numero_contrato;
SELECT count(*) AS used_requests_debug FROM public.cumpleanos_solicitudes WHERE outbox_id IS NOT NULL;
SELECT public.t_assert((SELECT count(*)=55 FROM public.cumpleanos_solicitudes WHERE outbox_id IS NOT NULL),'55 used synthetic requests loaded');
SELECT public.t_assert((SELECT id='a0000000-0000-4000-8000-000000000002' FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z')),'more than 50 used rows do not hide next eligible');

DO $$ DECLARE r jsonb; BEGIN
 r:=public.cumpleanos_solicitud_desde_devolucion('a0000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'QA creation failed: %',r; END IF;
END $$;
SELECT public.t_assert((SELECT id='a0000000-0000-4000-8000-000000000003' FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z')),'created request advances queue to next new contract');
DO $$ DECLARE r jsonb; BEGIN
 r:=public.cumpleanos_solicitud_desde_devolucion('a0000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'Second creation failed: %',r; END IF;
END $$;
SELECT public.t_assert((SELECT id='a0000000-0000-4000-8000-000000000007' FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z')),'birthday, reused Lead and open request are skipped without blocking the next eligible');
SELECT public.t_assert((SELECT estado='etapa_confirmada' FROM public.kommo_devolucion_outbox WHERE id='a0000000-0000-4000-8000-000000000001'),'historical outbox remains intact');

-- Claim exacto: fuera de corte no se reclama; otro outbox nunca se toca.
SELECT public.t_assert((SELECT count(*)=0 FROM public.claim_kommo_devolucion_outbox_exacto(gen_random_uuid(),gen_random_uuid(),'2026-12-14T00:00:00Z','a0000000-0000-4000-8000-000000000008')),'exact claim respects cutoff');
SELECT public.t_assert(NOT has_function_privilege('anon','public.claim_kommo_devolucion_outbox_exacto(uuid,uuid,timestamptz,uuid)','EXECUTE') AND NOT has_function_privilege('authenticated','public.cumpleanos_devolucion_siguiente(timestamptz,uuid)','EXECUTE'),'new SQL functions remain private');
SELECT public.t_assert(has_function_privilege('service_role','public.claim_kommo_devolucion_outbox_exacto(uuid,uuid,timestamptz,uuid)','EXECUTE') AND has_function_privilege('service_role','public.cumpleanos_devolucion_siguiente(timestamptz,uuid)','EXECUTE'),'internal service role can execute both functions');

-- Recuperación exclusiva y reconciliación vencida con fence nuevo.
-- El trigger productivo renovaría updated_at; se pausa solo para construir este fixture histórico.
ALTER TABLE public.kommo_devolucion_outbox DISABLE TRIGGER trg_kommo_devolucion_outbox_updated_at;
UPDATE public.kommo_devolucion_outbox SET claim_phase='claimed',updated_at=now()-interval '20 minutes' WHERE id='a0000000-0000-4000-8000-000000000009';
UPDATE public.kommo_devolucion_outbox SET claim_phase='remote_attempted',updated_at=now()-interval '20 minutes' WHERE id IN ('a0000000-0000-4000-8000-000000000010','a0000000-0000-4000-8000-000000000011');
ALTER TABLE public.kommo_devolucion_outbox ENABLE TRIGGER trg_kommo_devolucion_outbox_updated_at;
SELECT public.t_assert(public.recuperar_claim_devolucion_exacto(now()-interval '10 minutes','a0000000-0000-4000-8000-000000000009')=1,'stale exact QA claim is recovered');
SELECT public.t_assert((SELECT estado='pendiente' FROM public.kommo_devolucion_outbox WHERE id='a0000000-0000-4000-8000-000000000009'),'exact recovery rearms only its own non-remote claim');
SELECT public.t_assert((SELECT estado='verificacion_pendiente' FROM public.kommo_devolucion_outbox WHERE id='a0000000-0000-4000-8000-000000000010'),'exact recovery never touches another outbox');
SELECT public.t_assert((SELECT claim_generation=1 FROM public.claim_kommo_devolucion_reconciliacion(gen_random_uuid(),gen_random_uuid(),'2026-12-13T00:00:00Z',now()-interval '10 minutes','a0000000-0000-4000-8000-000000000010')),'stale reconciliation acquires a new generation');
SELECT public.t_assert((SELECT count(*)=0 FROM public.claim_kommo_devolucion_reconciliacion(gen_random_uuid(),gen_random_uuid(),'2026-12-13T00:00:00Z',now()-interval '10 minutes','a0000000-0000-4000-8000-000000000010')),'fresh reconciliation claim cannot be taken by another worker');
SELECT public.t_assert(NOT has_function_privilege('authenticated','public.cumpleanos_marcar_revision(uuid,timestamptz)','EXECUTE') AND has_function_privilege('service_role','public.cumpleanos_marcar_revision(uuid,timestamptz)','EXECUTE'),'response review cursor remains service-only');
SELECT id AS v3_review_id FROM public.cumpleanos_solicitudes WHERE cliente_id='10000000-0000-4000-8000-000000000006' \gset
SET ROLE service_role;
SELECT public.t_assert(public.cumpleanos_marcar_revision(:'v3_review_id',now()),'open response can be marked for fair rotation');
RESET ROLE;
SELECT public.t_assert((SELECT ultima_revision_at IS NOT NULL FROM public.cumpleanos_solicitudes WHERE cliente_id='10000000-0000-4000-8000-000000000006'),'response cursor persists without changing request state');
