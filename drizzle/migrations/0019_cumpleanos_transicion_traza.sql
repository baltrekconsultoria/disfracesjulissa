CREATE OR REPLACE FUNCTION public.cumpleanos_solicitud_transicion(p_id uuid, p_desde text[], p_hacia text, p_actor uuid, p_resultado jsonb, p_respuesta text, p_dia integer, p_mes integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; cierra boolean; inicia boolean;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN RETURN jsonb_build_object('ok',false,'code','no_autorizado'); END IF;
  IF p_hacia NOT IN ('bot_iniciado','respuesta_candidata','omitida','rechazada','vencida','cancelada') THEN RETURN jsonb_build_object('ok',false,'code','transicion_invalida'); END IF;
  SELECT * INTO s FROM public.cumpleanos_solicitudes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','no_encontrada'); END IF;
  IF NOT (s.estado = ANY (p_desde)) THEN RETURN jsonb_build_object('ok',false,'code','estado_cambiado','estado',s.estado); END IF;
  inicia := p_hacia = 'bot_iniciado' AND s.estado = 'preparada';
  IF p_hacia = 'bot_iniciado' AND s.estado NOT IN ('preparada','bot_iniciado') THEN RETURN jsonb_build_object('ok',false,'code','estado_cambiado','estado',s.estado); END IF;
  IF inicia AND s.vence_at <= now() THEN RETURN jsonb_build_object('ok',false,'code','vencida'); END IF;
  cierra := p_hacia IN ('omitida','rechazada','vencida','cancelada');
  UPDATE public.cumpleanos_solicitudes SET
    estado = p_hacia,
    updated_at = now(),
    bot_iniciado_at = CASE WHEN inicia THEN now() ELSE bot_iniciado_at END,
    bot_iniciado_por = CASE WHEN inicia THEN p_actor ELSE bot_iniciado_por END,
    respuesta_texto = COALESCE(p_respuesta, respuesta_texto),
    respuesta_dia = COALESCE(p_dia::smallint, respuesta_dia),
    respuesta_mes = COALESCE(p_mes::smallint, respuesta_mes),
    cerrado_at = CASE WHEN cierra THEN now() ELSE cerrado_at END,
    cerrado_por = CASE WHEN cierra THEN p_actor ELSE cerrado_por END,
    resultado = resultado || COALESCE(p_resultado, '{}'::jsonb)
  WHERE id = p_id;
  RETURN jsonb_build_object('ok',true,'estado',p_hacia);
END $$;
REVOKE ALL ON FUNCTION public.cumpleanos_solicitud_transicion(uuid,text[],text,uuid,jsonb,text,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cumpleanos_solicitud_transicion(uuid,text[],text,uuid,jsonb,text,integer,integer) TO service_role;