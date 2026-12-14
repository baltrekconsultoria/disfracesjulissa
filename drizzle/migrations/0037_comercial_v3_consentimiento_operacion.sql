-- Comercial V3: reutiliza consentimiento/BAJA V5 y reserva el único lanzamiento.
-- No otorga consentimiento, no activa controles/cron, no envía ni modifica devoluciones.

ALTER TABLE public.cumpleanos_solicitudes ADD COLUMN telefono_autorizado text;
COMMENT ON COLUMN public.cumpleanos_solicitudes.telefono_autorizado IS 'V3: identidad E.164 autorizada al crear; se exige igualdad canónica en la última barrera.';

-- Una decisión explicativa sobre las fuentes V5 existentes. OMITIR solo se supera
-- con un otorgado posterior, vigente y del mismo número; BAJA permanece bloqueante.
CREATE FUNCTION public._v3_elegibilidad_cumpleanos(p_cliente uuid, p_telefono text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c record; k record; tel text; omitida_at timestamptz;
BEGIN
  tel := public._v5_normalizar_telefono(p_telefono);
  IF p_cliente IS NULL OR tel IS NULL THEN
    RETURN jsonb_build_object('ok',false,'code','telefono_invalido');
  END IF;
  SELECT id,activo,telefono INTO c FROM public.clientes WHERE id=p_cliente;
  IF NOT FOUND OR NOT c.activo THEN RETURN jsonb_build_object('ok',false,'code','cliente_no_disponible'); END IF;
  IF public._v5_normalizar_telefono(c.telefono) IS DISTINCT FROM tel THEN
    RETURN jsonb_build_object('ok',false,'code','telefono_cambio');
  END IF;
  IF EXISTS (SELECT 1 FROM public.consentimiento_bajas_v5 b WHERE public._v5_mismo_telefono(b.telefono,tel)) THEN
    RETURN jsonb_build_object('ok',false,'code','baja');
  END IF;
  SELECT * INTO k FROM public.consentimientos_promocionales WHERE cliente_id=p_cliente ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','consentimiento_ausente'); END IF;
  IF k.estado='revocado' THEN RETURN jsonb_build_object('ok',false,'code','consentimiento_revocado'); END IF;
  IF k.estado<>'otorgado' OR k.canal<>'whatsapp' OR k.finalidad<>'promociones'
    OR length(btrim(k.evidencia))=0 OR k.ocurrido_at>now()
    OR NOT public._v5_mismo_telefono(k.telefono,tel) THEN
    RETURN jsonb_build_object('ok',false,'code','consentimiento_ausente');
  END IF;
  SELECT max(coalesce(s.cerrado_at,s.updated_at)) INTO omitida_at
  FROM public.cumpleanos_solicitudes s WHERE s.cliente_id=p_cliente AND s.estado='omitida';
  IF omitida_at IS NOT NULL AND k.ocurrido_at<=omitida_at THEN
    RETURN jsonb_build_object('ok',false,'code','omitida_sin_reingreso');
  END IF;
  RETURN jsonb_build_object(
    'ok',true,'telefono',tel,'consentimiento_id',k.id,'consentimiento_revision',k.revision,
    'consentimiento_at',k.ocurrido_at
  );
END $$;
REVOKE ALL ON FUNCTION public._v3_elegibilidad_cumpleanos(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._v3_elegibilidad_cumpleanos(uuid,text) TO service_role;

-- Toda solicitud nueva, manual o automática, exige consentimiento real del número actual.
CREATE OR REPLACE FUNCTION public.cumpleanos_solicitud_crear(
  p_cliente uuid,p_contacto bigint,p_lead bigint,p_contrato text,p_actor uuid,p_vigencia_horas integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c record; nueva uuid; elegibilidad jsonb;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor,'admin'::public.app_role) THEN RETURN jsonb_build_object('ok',false,'code','no_autorizado'); END IF;
  IF p_cliente IS NULL OR p_contacto IS NULL OR p_lead IS NULL OR p_vigencia_horas IS NULL OR p_vigencia_horas<1 OR p_vigencia_horas>168 THEN
    RETURN jsonb_build_object('ok',false,'code','datos_invalidos');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('cumpleanos_lead:'||p_lead::text,0));
  PERFORM pg_advisory_xact_lock(hashtextextended('cumpleanos_cliente:'||p_cliente::text,0));
  SELECT id,activo,kommo_contact_id,telefono INTO c FROM public.clientes WHERE id=p_cliente FOR UPDATE;
  IF NOT FOUND OR NOT c.activo THEN RETURN jsonb_build_object('ok',false,'code','cliente_no_disponible'); END IF;
  IF c.kommo_contact_id IS DISTINCT FROM p_contacto THEN RETURN jsonb_build_object('ok',false,'code','identidad_inconsistente'); END IF;
  elegibilidad := public._v3_elegibilidad_cumpleanos(p_cliente,c.telefono);
  IF NOT (elegibilidad->>'ok')::boolean THEN RETURN elegibilidad; END IF;
  IF EXISTS (SELECT 1 FROM public.cliente_cumpleanos WHERE cliente_id=p_cliente) THEN RETURN jsonb_build_object('ok',false,'code','cumpleanos_existente'); END IF;
  IF p_contrato IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.contratos WHERE numero_contrato=p_contrato AND cliente_id=p_cliente) THEN
    RETURN jsonb_build_object('ok',false,'code','contrato_no_corresponde');
  END IF;
  IF EXISTS (SELECT 1 FROM public.cumpleanos_solicitudes WHERE kommo_lead_id=p_lead AND bot_iniciado_at IS NOT NULL) THEN
    RETURN jsonb_build_object('ok',false,'code','lead_reutilizado');
  END IF;
  IF EXISTS (SELECT 1 FROM public.cumpleanos_solicitudes WHERE (cliente_id=p_cliente OR kommo_lead_id=p_lead) AND estado IN ('preparada','bot_iniciado','respuesta_candidata')) THEN
    RETURN jsonb_build_object('ok',false,'code','solicitud_abierta');
  END IF;
  INSERT INTO public.cumpleanos_solicitudes (
    cliente_id,kommo_contact_id,kommo_lead_id,numero_contrato,creado_por,vence_at,telefono_autorizado,resultado
  ) VALUES (
    p_cliente,p_contacto,p_lead,p_contrato,p_actor,now()+make_interval(hours=>p_vigencia_horas),
    elegibilidad->>'telefono',jsonb_build_object('consentimiento_creacion',elegibilidad)
  ) RETURNING id INTO nueva;
  RETURN jsonb_build_object('ok',true,'id',nueva);
END $$;
REVOKE ALL ON FUNCTION public.cumpleanos_solicitud_crear(uuid,bigint,bigint,text,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cumpleanos_solicitud_crear(uuid,bigint,bigint,text,uuid,integer) TO service_role;

-- Filtra consentimiento/BAJA/OMITIR antes del LIMIT, sin duplicar la regla en SQL.
CREATE OR REPLACE FUNCTION public.cumpleanos_devolucion_siguiente(p_inicio timestamptz,p_outbox uuid DEFAULT NULL)
RETURNS TABLE(id uuid,numero_contrato text,kommo_lead_id bigint,recepcion_final_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT o.id,o.numero_contrato,o.kommo_lead_id,o.recepcion_final_at
  FROM public.kommo_devolucion_outbox o
  JOIN public.contratos ct ON ct.numero_contrato=o.numero_contrato
  JOIN public.clientes cl ON cl.id=ct.cliente_id
  WHERE p_inicio IS NOT NULL
    AND o.estado='etapa_confirmada'
    AND o.recepcion_final_at>=p_inicio
    AND (p_outbox IS NULL OR o.id=p_outbox)
    AND cl.activo AND cl.kommo_contact_id IS NOT NULL
    AND (public._v3_elegibilidad_cumpleanos(cl.id,cl.telefono)->>'ok')::boolean
    AND NOT EXISTS (SELECT 1 FROM public.cliente_cumpleanos cc WHERE cc.cliente_id=cl.id)
    AND NOT EXISTS (SELECT 1 FROM public.cumpleanos_solicitudes s WHERE s.outbox_id=o.id)
    AND NOT EXISTS (SELECT 1 FROM public.cumpleanos_solicitudes s WHERE s.cliente_id=cl.id AND s.estado IN ('preparada','bot_iniciado','respuesta_candidata'))
    AND NOT EXISTS (SELECT 1 FROM public.cumpleanos_solicitudes s WHERE s.kommo_lead_id=o.kommo_lead_id AND (s.bot_iniciado_at IS NOT NULL OR s.estado IN ('preparada','bot_iniciado','respuesta_candidata')))
    AND EXISTS (SELECT 1 FROM public.alquileres a WHERE a.numero_contrato=o.numero_contrato AND a.estado<>'anulado')
    AND NOT EXISTS (SELECT 1 FROM public.alquileres a WHERE a.numero_contrato=o.numero_contrato AND a.estado<>'anulado' AND a.kommo_lead_id IS DISTINCT FROM o.kommo_lead_id)
  ORDER BY o.recepcion_final_at,o.created_at LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.cumpleanos_devolucion_siguiente(timestamptz,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cumpleanos_devolucion_siguiente(timestamptz,uuid) TO service_role;

-- Última operación local antes del POST. En modo automático también exige que
-- el control completo siga siendo exactamente el autorizado al iniciar el worker.
-- La reserva bot_iniciado impide una segunda autorización concurrente.
CREATE FUNCTION public.cumpleanos_solicitud_autorizar_bot(
  p_id uuid,p_actor uuid,p_telefono_verificado text,p_control text DEFAULT NULL,p_scheduler text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s record; elegibilidad jsonb; tel text; actual text; motivo text; modo text; cliente_actual record;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor,'admin'::public.app_role) THEN RETURN jsonb_build_object('ok',false,'code','no_autorizado'); END IF;
  modo := CASE WHEN p_control IS NULL THEN 'manual' ELSE 'automatico' END;
  PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
  SELECT * INTO s FROM public.cumpleanos_solicitudes WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','no_encontrada'); END IF;
  IF s.estado<>'preparada' THEN RETURN jsonb_build_object('ok',false,'code','estado_cambiado','estado',s.estado); END IF;
  IF s.vence_at<=clock_timestamp() THEN RETURN jsonb_build_object('ok',false,'code','vencida','estado',s.estado); END IF;
  IF s.origen='devolucion' AND p_control IS NULL THEN RETURN jsonb_build_object('ok',false,'code','control_automatico_requerido'); END IF;
  IF p_control IS NOT NULL THEN
    SELECT value INTO actual FROM public.app_internal_config WHERE key='kommo_cumpleanos_automatica' FOR SHARE;
    IF NOT FOUND OR actual IS DISTINCT FROM p_control THEN motivo := 'alcance_revocado'; END IF;
  END IF;
  IF motivo IS NULL AND p_scheduler IS NOT NULL THEN
    SELECT value INTO actual FROM public.app_internal_config WHERE key='kommo_cumpleanos_scheduler' FOR SHARE;
    IF NOT FOUND OR actual IS DISTINCT FROM p_scheduler THEN motivo := 'programacion_revocada'; END IF;
  END IF;
  tel := public._v5_normalizar_telefono(p_telefono_verificado);
  IF motivo IS NULL AND (tel IS NULL OR s.telefono_autorizado IS NULL OR tel IS DISTINCT FROM s.telefono_autorizado) THEN
    motivo := 'telefono_no_coincide';
  END IF;
  SELECT id,kommo_contact_id INTO cliente_actual FROM public.clientes WHERE id=s.cliente_id FOR UPDATE;
  IF motivo IS NULL AND (NOT FOUND OR cliente_actual.kommo_contact_id IS DISTINCT FROM s.kommo_contact_id) THEN
    motivo := 'identidad_inconsistente';
  END IF;
  elegibilidad := public._v3_elegibilidad_cumpleanos(s.cliente_id,s.telefono_autorizado);
  IF motivo IS NULL AND NOT (elegibilidad->>'ok')::boolean THEN motivo := elegibilidad->>'code'; END IF;
  -- clock_timestamp importa: los bloqueos pueden haber esperado y la ventana QA ya pudo vencer.
  IF motivo IS NULL AND s.vence_at<=clock_timestamp() THEN RETURN jsonb_build_object('ok',false,'code','vencida','estado',s.estado); END IF;
  IF motivo IS NULL AND p_control IS NOT NULL
    AND (p_control::jsonb->>'whatsapp_ventana_hasta') IS NOT NULL
    AND (p_control::jsonb->>'whatsapp_ventana_hasta')::timestamptz<=clock_timestamp() THEN
    motivo := 'mensajeria_no_vigente';
  END IF;
  IF motivo IS NOT NULL THEN
    UPDATE public.cumpleanos_solicitudes SET estado='cancelada',updated_at=now(),cerrado_at=now(),cerrado_por=p_actor,
      resultado=resultado||jsonb_build_object('autorizacion',jsonb_build_object('ok',false,'code',motivo,'modo',modo,'at',now()))
    WHERE id=s.id;
    RETURN jsonb_build_object('ok',false,'code',motivo,'estado','cancelada');
  END IF;
  UPDATE public.cumpleanos_solicitudes SET estado='bot_iniciado',updated_at=now(),bot_iniciado_at=now(),bot_iniciado_por=p_actor,
    resultado=resultado||jsonb_build_object('autorizacion',jsonb_build_object('ok',true,'modo',modo,'at',now(),'consentimiento',elegibilidad))
  WHERE id=s.id;
  RETURN jsonb_build_object('ok',true,'estado','bot_iniciado');
END $$;
REVOKE ALL ON FUNCTION public.cumpleanos_solicitud_autorizar_bot(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cumpleanos_solicitud_autorizar_bot(uuid,uuid,text,text,text) TO service_role;
COMMENT ON FUNCTION public.cumpleanos_solicitud_autorizar_bot(uuid,uuid,text,text,text) IS 'V3: revalida control, número, consentimiento, BAJA y OMITIR; reserva una sola vez antes de Kommo. Incierto nunca rearma.';
