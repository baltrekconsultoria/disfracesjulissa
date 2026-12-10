CREATE TABLE public.cumpleanos_solicitudes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  kommo_contact_id bigint NOT NULL,
  kommo_lead_id bigint NOT NULL,
  numero_contrato text,
  estado text NOT NULL DEFAULT 'preparada',
  creado_por uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  vence_at timestamptz NOT NULL,
  bot_iniciado_at timestamptz,
  bot_iniciado_por uuid,
  respuesta_texto text,
  respuesta_dia smallint,
  respuesta_mes smallint,
  cerrado_at timestamptz,
  cerrado_por uuid,
  resultado jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT cumpleanos_solicitudes_estado_check CHECK (estado IN ('preparada','bot_iniciado','respuesta_candidata','confirmada','omitida','rechazada','vencida','cancelada'))
);
CREATE UNIQUE INDEX cumpleanos_solicitudes_una_abierta_cliente ON public.cumpleanos_solicitudes (cliente_id)
  WHERE estado IN ('preparada','bot_iniciado','respuesta_candidata');
CREATE UNIQUE INDEX cumpleanos_solicitudes_una_abierta_lead ON public.cumpleanos_solicitudes (kommo_lead_id)
  WHERE estado IN ('preparada','bot_iniciado','respuesta_candidata');
CREATE INDEX cumpleanos_solicitudes_lead_idx ON public.cumpleanos_solicitudes (kommo_lead_id, created_at DESC);
CREATE INDEX cumpleanos_solicitudes_created_idx ON public.cumpleanos_solicitudes (created_at DESC);
ALTER TABLE public.cumpleanos_solicitudes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cumpleanos_solicitudes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cumpleanos_solicitudes TO authenticated;
CREATE POLICY cumpleanos_solicitudes_admin_select ON public.cumpleanos_solicitudes FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE FUNCTION public.cumpleanos_solicitud_crear(p_cliente uuid, p_contacto bigint, p_lead bigint, p_contrato text, p_actor uuid, p_vigencia_horas integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; nueva uuid;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN RETURN jsonb_build_object('ok',false,'code','no_autorizado'); END IF;
  IF p_cliente IS NULL OR p_contacto IS NULL OR p_lead IS NULL OR p_vigencia_horas IS NULL OR p_vigencia_horas < 1 OR p_vigencia_horas > 168 THEN
    RETURN jsonb_build_object('ok',false,'code','datos_invalidos'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('cumpleanos_lead:' || p_lead::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('cumpleanos_cliente:' || p_cliente::text, 0));
  SELECT id, activo, kommo_contact_id INTO c FROM public.clientes WHERE id = p_cliente;
  IF NOT FOUND OR NOT c.activo THEN RETURN jsonb_build_object('ok',false,'code','cliente_no_disponible'); END IF;
  IF c.kommo_contact_id IS DISTINCT FROM p_contacto THEN RETURN jsonb_build_object('ok',false,'code','identidad_inconsistente'); END IF;
  IF EXISTS (SELECT 1 FROM public.cliente_cumpleanos WHERE cliente_id = p_cliente) THEN RETURN jsonb_build_object('ok',false,'code','cumpleanos_existente'); END IF;
  IF p_contrato IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.contratos WHERE numero_contrato = p_contrato AND cliente_id = p_cliente) THEN
    RETURN jsonb_build_object('ok',false,'code','contrato_no_corresponde'); END IF;
  IF EXISTS (SELECT 1 FROM public.cumpleanos_solicitudes WHERE kommo_lead_id = p_lead AND bot_iniciado_at IS NOT NULL) THEN
    RETURN jsonb_build_object('ok',false,'code','lead_reutilizado'); END IF;
  IF EXISTS (SELECT 1 FROM public.cumpleanos_solicitudes WHERE (cliente_id = p_cliente OR kommo_lead_id = p_lead) AND estado IN ('preparada','bot_iniciado','respuesta_candidata')) THEN
    RETURN jsonb_build_object('ok',false,'code','solicitud_abierta'); END IF;
  INSERT INTO public.cumpleanos_solicitudes (cliente_id, kommo_contact_id, kommo_lead_id, numero_contrato, creado_por, vence_at)
  VALUES (p_cliente, p_contacto, p_lead, p_contrato, p_actor, now() + make_interval(hours => p_vigencia_horas))
  RETURNING id INTO nueva;
  RETURN jsonb_build_object('ok',true,'id',nueva);
END $$;

CREATE FUNCTION public.cumpleanos_solicitud_transicion(p_id uuid, p_desde text[], p_hacia text, p_actor uuid, p_resultado jsonb, p_respuesta text, p_dia integer, p_mes integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; cierra boolean;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN RETURN jsonb_build_object('ok',false,'code','no_autorizado'); END IF;
  IF p_hacia NOT IN ('bot_iniciado','respuesta_candidata','omitida','rechazada','vencida','cancelada') THEN RETURN jsonb_build_object('ok',false,'code','transicion_invalida'); END IF;
  SELECT * INTO s FROM public.cumpleanos_solicitudes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','no_encontrada'); END IF;
  IF NOT (s.estado = ANY (p_desde)) THEN RETURN jsonb_build_object('ok',false,'code','estado_cambiado','estado',s.estado); END IF;
  IF p_hacia = 'bot_iniciado' AND s.vence_at <= now() THEN RETURN jsonb_build_object('ok',false,'code','vencida'); END IF;
  IF p_hacia = 'bot_iniciado' AND s.estado <> 'preparada' THEN RETURN jsonb_build_object('ok',false,'code','estado_cambiado','estado',s.estado); END IF;
  cierra := p_hacia IN ('omitida','rechazada','vencida','cancelada');
  UPDATE public.cumpleanos_solicitudes SET
    estado = p_hacia,
    updated_at = now(),
    bot_iniciado_at = CASE WHEN p_hacia = 'bot_iniciado' THEN now() ELSE bot_iniciado_at END,
    bot_iniciado_por = CASE WHEN p_hacia = 'bot_iniciado' THEN p_actor ELSE bot_iniciado_por END,
    respuesta_texto = COALESCE(p_respuesta, respuesta_texto),
    respuesta_dia = COALESCE(p_dia::smallint, respuesta_dia),
    respuesta_mes = COALESCE(p_mes::smallint, respuesta_mes),
    cerrado_at = CASE WHEN cierra THEN now() ELSE cerrado_at END,
    cerrado_por = CASE WHEN cierra THEN p_actor ELSE cerrado_por END,
    resultado = resultado || COALESCE(p_resultado, '{}'::jsonb)
  WHERE id = p_id;
  RETURN jsonb_build_object('ok',true,'estado',p_hacia);
END $$;

CREATE FUNCTION public.cumpleanos_solicitud_consumir(p_id uuid, p_actor uuid, p_dia integer, p_mes integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; c record; insertado uuid; max_dia integer;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN RETURN jsonb_build_object('ok',false,'code','no_autorizado'); END IF;
  SELECT * INTO s FROM public.cumpleanos_solicitudes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','no_encontrada'); END IF;
  IF s.estado = 'confirmada' THEN RETURN jsonb_build_object('ok',false,'code','ya_consumida'); END IF;
  IF s.estado <> 'respuesta_candidata' THEN RETURN jsonb_build_object('ok',false,'code','estado_cambiado','estado',s.estado); END IF;
  IF s.respuesta_dia IS DISTINCT FROM p_dia::smallint OR s.respuesta_mes IS DISTINCT FROM p_mes::smallint THEN RETURN jsonb_build_object('ok',false,'code','fecha_no_coincide'); END IF;
  IF s.vence_at <= now() THEN
    UPDATE public.cumpleanos_solicitudes SET estado = 'vencida', cerrado_at = now(), cerrado_por = p_actor, updated_at = now(), resultado = resultado || jsonb_build_object('code','vencida') WHERE id = p_id;
    RETURN jsonb_build_object('ok',false,'code','vencida');
  END IF;
  IF p_mes IS NULL OR p_dia IS NULL OR p_mes < 1 OR p_mes > 12 THEN RETURN jsonb_build_object('ok',false,'code','fecha_invalida'); END IF;
  max_dia := CASE p_mes WHEN 2 THEN 29 WHEN 4 THEN 30 WHEN 6 THEN 30 WHEN 9 THEN 30 WHEN 11 THEN 30 ELSE 31 END;
  IF p_dia < 1 OR p_dia > max_dia THEN RETURN jsonb_build_object('ok',false,'code','fecha_invalida'); END IF;
  SELECT activo, kommo_contact_id INTO c FROM public.clientes WHERE id = s.cliente_id FOR SHARE;
  IF NOT FOUND OR NOT c.activo OR c.kommo_contact_id IS DISTINCT FROM s.kommo_contact_id THEN
    UPDATE public.cumpleanos_solicitudes SET estado = 'rechazada', cerrado_at = now(), cerrado_por = p_actor, updated_at = now(), resultado = resultado || jsonb_build_object('code','identidad_inconsistente') WHERE id = p_id;
    RETURN jsonb_build_object('ok',false,'code','identidad_inconsistente');
  END IF;
  INSERT INTO public.cliente_cumpleanos (cliente_id, dia, mes, actualizado_por)
  VALUES (s.cliente_id, p_dia, p_mes, p_actor) ON CONFLICT (cliente_id) DO NOTHING RETURNING cliente_id INTO insertado;
  IF insertado IS NULL THEN
    UPDATE public.cumpleanos_solicitudes SET estado = 'rechazada', cerrado_at = now(), cerrado_por = p_actor, updated_at = now(), resultado = resultado || jsonb_build_object('code','cumpleanos_existente') WHERE id = p_id;
    RETURN jsonb_build_object('ok',false,'code','cumpleanos_existente');
  END IF;
  UPDATE public.cumpleanos_solicitudes SET estado = 'confirmada', cerrado_at = now(), cerrado_por = p_actor, updated_at = now(), resultado = resultado || jsonb_build_object('code','confirmada') WHERE id = p_id;
  RETURN jsonb_build_object('ok',true,'code','confirmada');
END $$;

REVOKE ALL ON FUNCTION public.cumpleanos_solicitud_crear(uuid,bigint,bigint,text,uuid,integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cumpleanos_solicitud_transicion(uuid,text[],text,uuid,jsonb,text,integer,integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cumpleanos_solicitud_consumir(uuid,uuid,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cumpleanos_solicitud_crear(uuid,bigint,bigint,text,uuid,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.cumpleanos_solicitud_transicion(uuid,text[],text,uuid,jsonb,text,integer,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.cumpleanos_solicitud_consumir(uuid,uuid,integer,integer) TO service_role;