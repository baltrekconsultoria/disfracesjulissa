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

-- Teléfonos y consentimientos sintéticos; la regla bajo prueba lee las tablas V5 reales.
WITH n AS (SELECT id,row_number() OVER(ORDER BY id) AS i FROM public.clientes)
UPDATE public.clientes c SET telefono='+5190000'||lpad(n.i::text,4,'0') FROM n WHERE c.id=n.id;
INSERT INTO public.consentimientos_promocionales(cliente_id,revision,estado,telefono,origen,evidencia,texto_version,ocurrido_at,registrado_por)
SELECT id,1,'otorgado',telefono,'PRUEBA_AISLADA','EVIDENCIA SINTETICA','QA-V3',now()-interval '2 hours','00000000-0000-4000-8000-000000000001' FROM public.clientes;
INSERT INTO public.app_internal_config(key,value) VALUES
 ('kommo_cumpleanos_automatica','{"habilitado":true}'),
 ('kommo_cumpleanos_scheduler','{"habilitado":true,"cron":"0 * * * *"}');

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
-- Las 55 filas consumidas también tienen identidad y consentimiento válidos: solo las barreras heredadas las excluyen.
WITH n AS (SELECT id,row_number() OVER(ORDER BY id) AS i FROM public.clientes WHERE id::text LIKE '20000000-%')
UPDATE public.clientes c SET telefono='+5192000'||lpad(n.i::text,4,'0') FROM n WHERE c.id=n.id;
INSERT INTO public.consentimientos_promocionales(cliente_id,revision,estado,telefono,origen,evidencia,texto_version,ocurrido_at,registrado_por)
SELECT id,1,'otorgado',telefono,'PRUEBA_AISLADA','EVIDENCIA SINTETICA','QA-V3',now()-interval '2 hours','00000000-0000-4000-8000-000000000001' FROM public.clientes WHERE id::text LIKE '20000000-%';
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

-- Consentimiento, BAJA y OMITIR: identidades y fechas completamente sintéticas.
INSERT INTO public.clientes(id,nombre,kommo_contact_id,telefono) SELECT
 ('30000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,
 (ARRAY['SIN CONSENTIMIENTO','BAJA','OMITIO','REINGRESO','REVOCADO','OTRO TELEFONO','CONTROL APAGADO','BAJA TARDIA','OMITIR TARDIO','SCHEDULER APAGADO','TELEFONO DISTINTO','REVOCACION TARDIA','CARRERA FENCE','CONTACTO CAMBIADO','VENTANA VENCIDA'])[i],
 8000+i,'+519100000'||lpad(i::text,2,'0') FROM generate_series(1,15) i;
INSERT INTO public.contratos(numero_contrato,cliente_id) SELECT 'GUARD-'||right(id::text,12),id FROM public.clientes WHERE id::text LIKE '30000000-%';
INSERT INTO public.alquileres(numero_contrato,cliente_id,kommo_lead_id) SELECT ct.numero_contrato,ct.cliente_id,12000+row_number() OVER(ORDER BY ct.numero_contrato) FROM public.contratos ct WHERE ct.numero_contrato LIKE 'GUARD-%';
INSERT INTO public.kommo_devolucion_outbox(id,numero_contrato,kommo_lead_id,recepcion_final_at,estado)
SELECT ('c0000000-0000-4000-8000-'||right(ct.numero_contrato,12))::uuid,ct.numero_contrato,a.kommo_lead_id,'2026-12-13T04:00:00Z','etapa_confirmada'
FROM public.contratos ct JOIN public.alquileres a USING(numero_contrato) WHERE ct.numero_contrato LIKE 'GUARD-%';
INSERT INTO public.consentimientos_promocionales(cliente_id,revision,estado,telefono,origen,evidencia,texto_version,ocurrido_at,registrado_por)
SELECT id,1,'otorgado',telefono,'PRUEBA_AISLADA','EVIDENCIA SINTETICA','QA-V3',now()-interval '3 hours','00000000-0000-4000-8000-000000000001'
FROM public.clientes WHERE id::text LIKE '30000000-%' AND right(id::text,12)::integer<>1;
UPDATE public.consentimientos_promocionales SET telefono='+51999999999' WHERE cliente_id='30000000-0000-4000-8000-000000000006';
INSERT INTO public.consentimiento_bajas_v5(mensaje_id,telefono,recibido_at) SELECT 'BAJA-INICIAL',telefono,now()-interval '1 hour' FROM public.clientes WHERE id='30000000-0000-4000-8000-000000000002';
INSERT INTO public.cumpleanos_solicitudes(cliente_id,kommo_contact_id,kommo_lead_id,estado,creado_por,vence_at,cerrado_at)
SELECT id,kommo_contact_id,20000+right(id::text,12)::integer,'omitida','00000000-0000-4000-8000-000000000001',now()+interval '1 day',now()-interval '1 hour'
FROM public.clientes WHERE id IN ('30000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000004');
UPDATE public.consentimientos_promocionales SET ocurrido_at=now()-interval '30 minutes' WHERE cliente_id='30000000-0000-4000-8000-000000000004';
INSERT INTO public.consentimientos_promocionales(cliente_id,revision,estado,telefono,origen,evidencia,texto_version,ocurrido_at,registrado_por)
SELECT id,2,'revocado',telefono,'PRUEBA_AISLADA','REVOCACION SINTETICA','QA-V3',now()-interval '1 hour','00000000-0000-4000-8000-000000000001'
FROM public.clientes WHERE id='30000000-0000-4000-8000-000000000005';

SELECT public.t_assert((SELECT count(*)=0 FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z','c0000000-0000-4000-8000-000000000001')),'missing consent is filtered before queue limit');
SELECT public.t_assert((SELECT count(*)=0 FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z','c0000000-0000-4000-8000-000000000002')),'BAJA is filtered before queue limit');
SELECT public.t_assert((SELECT count(*)=0 FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z','c0000000-0000-4000-8000-000000000003')),'OMITIR without later opt-in is filtered');
SELECT public.t_assert((SELECT id='c0000000-0000-4000-8000-000000000004' FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z','c0000000-0000-4000-8000-000000000004')),'later express opt-in permits participation after OMITIR');
SELECT public.t_assert((SELECT count(*)=0 FROM public.cumpleanos_devolucion_siguiente('2026-12-13T00:00:00Z','c0000000-0000-4000-8000-000000000006')),'consent for another number is not reusable');

DO $$ DECLARE r jsonb; BEGIN
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',48);
 IF r->>'code'<>'consentimiento_ausente' THEN RAISE EXCEPTION 'missing consent creation: %',r; END IF;
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001',48);
 IF r->>'code'<>'baja' THEN RAISE EXCEPTION 'BAJA creation: %',r; END IF;
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001',48);
 IF r->>'code'<>'omitida_sin_reingreso' THEN RAISE EXCEPTION 'OMITIR creation: %',r; END IF;
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'express reentry creation: %',r; END IF;
END $$;
SELECT id AS reentry_request FROM public.cumpleanos_solicitudes WHERE cliente_id='30000000-0000-4000-8000-000000000004' AND estado='preparada' \gset
SELECT public.t_assert((SELECT telefono_autorizado='+51910000004' FROM public.cumpleanos_solicitudes WHERE id=:'reentry_request'),'request persists exact canonical authorized phone');
SELECT public.t_assert((SELECT public.cumpleanos_solicitud_autorizar_bot(:'reentry_request','00000000-0000-4000-8000-000000000001','+51910000004',NULL,NULL)->>'code'='control_automatico_requerido'),'manual path cannot bypass automatic control');
SELECT public.t_assert((SELECT (public.cumpleanos_solicitud_autorizar_bot(:'reentry_request','00000000-0000-4000-8000-000000000001','051 910 000 004','{"habilitado":true}',NULL)->>'ok')::boolean),'final atomic fence accepts matching phone and later opt-in');
SELECT public.t_assert((SELECT estado='bot_iniciado' AND bot_iniciado_at IS NOT NULL FROM public.cumpleanos_solicitudes WHERE id=:'reentry_request'),'successful fence reserves exactly one remote attempt');
SELECT public.t_assert((SELECT public.cumpleanos_solicitud_autorizar_bot(:'reentry_request','00000000-0000-4000-8000-000000000001','+51910000004','{"habilitado":true}',NULL)->>'code'='estado_cambiado'),'second authorization cannot reserve another attempt');

DO $$ DECLARE r jsonb; BEGIN
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'control fixture creation: %',r; END IF;
END $$;
UPDATE public.app_internal_config SET value='{"habilitado":false}' WHERE key='kommo_cumpleanos_automatica';
SELECT id AS control_request FROM public.cumpleanos_solicitudes WHERE cliente_id='30000000-0000-4000-8000-000000000007' \gset
SELECT public.t_assert((SELECT public.cumpleanos_solicitud_autorizar_bot(:'control_request','00000000-0000-4000-8000-000000000001','+51910000007','{"habilitado":true}',NULL)->>'code'='alcance_revocado'),'changed main control cancels final authorization');
SELECT public.t_assert((SELECT estado='cancelada' FROM public.cumpleanos_solicitudes WHERE id=:'control_request'),'revoked control leaves a closed auditable request');
UPDATE public.app_internal_config SET value='{"habilitado":true}' WHERE key='kommo_cumpleanos_automatica';

DO $$ DECLARE r jsonb; BEGIN
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000008','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'late BAJA fixture creation: %',r; END IF;
END $$;
INSERT INTO public.consentimiento_bajas_v5(mensaje_id,telefono,recibido_at) VALUES('BAJA-TARDIA','+51910000008',now());
SELECT id AS late_baja_request FROM public.cumpleanos_solicitudes WHERE cliente_id='30000000-0000-4000-8000-000000000008' \gset
SELECT public.t_assert((SELECT public.cumpleanos_solicitud_autorizar_bot(:'late_baja_request','00000000-0000-4000-8000-000000000001','+51910000008','{"habilitado":true}',NULL)->>'code'='baja'),'BAJA after creation is revalidated at final fence');

DO $$ DECLARE r jsonb; BEGIN
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000009','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'late OMITIR fixture creation: %',r; END IF;
END $$;
INSERT INTO public.cumpleanos_solicitudes(cliente_id,kommo_contact_id,kommo_lead_id,estado,creado_por,vence_at,cerrado_at)
VALUES('30000000-0000-4000-8000-000000000009',8009,20009,'omitida','00000000-0000-4000-8000-000000000001',now()+interval '1 day',now());
SELECT id AS late_omit_request FROM public.cumpleanos_solicitudes WHERE cliente_id='30000000-0000-4000-8000-000000000009' AND estado='preparada' \gset
SELECT public.t_assert((SELECT public.cumpleanos_solicitud_autorizar_bot(:'late_omit_request','00000000-0000-4000-8000-000000000001','+51910000009','{"habilitado":true}',NULL)->>'code'='omitida_sin_reingreso'),'OMITIR after creation blocks final authorization');

DO $$ DECLARE r jsonb; BEGIN
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'scheduler fixture creation: %',r; END IF;
END $$;
UPDATE public.app_internal_config SET value='{"habilitado":false,"cron":"0 * * * *"}' WHERE key='kommo_cumpleanos_scheduler';
SELECT id AS scheduler_request FROM public.cumpleanos_solicitudes WHERE cliente_id='30000000-0000-4000-8000-000000000010' \gset
SELECT public.t_assert((SELECT public.cumpleanos_solicitud_autorizar_bot(:'scheduler_request','00000000-0000-4000-8000-000000000001','+51910000010','{"habilitado":true}','{"habilitado":true,"cron":"0 * * * *"}')->>'code'='programacion_revocada'),'scheduler OFF is revalidated at final fence');
UPDATE public.app_internal_config SET value='{"habilitado":true,"cron":"0 * * * *"}' WHERE key='kommo_cumpleanos_scheduler';

DO $$ DECLARE r jsonb; BEGIN
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'phone fixture creation: %',r; END IF;
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'revocation fixture creation: %',r; END IF;
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'contact fixture creation: %',r; END IF;
 r:=public.cumpleanos_solicitud_desde_devolucion('c0000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000001',48);
 IF NOT (r->>'ok')::boolean THEN RAISE EXCEPTION 'window fixture creation: %',r; END IF;
END $$;
SELECT id AS phone_request FROM public.cumpleanos_solicitudes WHERE cliente_id='30000000-0000-4000-8000-000000000011' \gset
SELECT public.t_assert((SELECT public.cumpleanos_solicitud_autorizar_bot(:'phone_request','00000000-0000-4000-8000-000000000001','+51999999999','{"habilitado":true}',NULL)->>'code'='telefono_no_coincide'),'different remote phone cannot use authorized snapshot');
INSERT INTO public.consentimientos_promocionales(cliente_id,revision,estado,telefono,origen,evidencia,texto_version,ocurrido_at,registrado_por)
SELECT id,2,'revocado',telefono,'PRUEBA_AISLADA','REVOCACION TARDIA SINTETICA','QA-V3',now(),'00000000-0000-4000-8000-000000000001'
FROM public.clientes WHERE id='30000000-0000-4000-8000-000000000012';
SELECT id AS revoked_request FROM public.cumpleanos_solicitudes WHERE cliente_id='30000000-0000-4000-8000-000000000012' \gset
SELECT public.t_assert((SELECT public.cumpleanos_solicitud_autorizar_bot(:'revoked_request','00000000-0000-4000-8000-000000000001','+51910000012','{"habilitado":true}',NULL)->>'code'='consentimiento_revocado'),'consent revocation after creation blocks final authorization');
UPDATE public.clientes SET kommo_contact_id=99999 WHERE id='30000000-0000-4000-8000-000000000014';
SELECT id AS contact_request FROM public.cumpleanos_solicitudes WHERE cliente_id='30000000-0000-4000-8000-000000000014' \gset
SELECT public.t_assert((SELECT public.cumpleanos_solicitud_autorizar_bot(:'contact_request','00000000-0000-4000-8000-000000000001','+51910000014','{"habilitado":true}',NULL)->>'code'='identidad_inconsistente'),'contact change is revalidated under row lock');
UPDATE public.app_internal_config SET value='{"habilitado":true,"whatsapp_ventana_hasta":"2000-01-01T00:00:00Z"}' WHERE key='kommo_cumpleanos_automatica';
SELECT id AS window_request FROM public.cumpleanos_solicitudes WHERE cliente_id='30000000-0000-4000-8000-000000000015' \gset
SELECT public.t_assert((SELECT public.cumpleanos_solicitud_autorizar_bot(:'window_request','00000000-0000-4000-8000-000000000001','+51910000015','{"habilitado":true,"whatsapp_ventana_hasta":"2000-01-01T00:00:00Z"}',NULL)->>'code'='mensajeria_no_vigente'),'expired QA window is rechecked after locks');
UPDATE public.app_internal_config SET value='{"habilitado":true}' WHERE key='kommo_cumpleanos_automatica';
SELECT public.t_assert(NOT has_function_privilege('authenticated','public.cumpleanos_solicitud_autorizar_bot(uuid,uuid,text,text,text)','EXECUTE') AND has_function_privilege('service_role','public.cumpleanos_solicitud_autorizar_bot(uuid,uuid,text,text,text)','EXECUTE'),'final launch fence remains service-only');
