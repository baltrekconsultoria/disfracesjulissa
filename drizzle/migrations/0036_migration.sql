CREATE OR REPLACE FUNCTION public.cerrar_revision_kommo_envio(p_envio_id uuid, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_e public.kommo_envios%ROWTYPE; v_motivo text := upper(btrim(coalesce(p_motivo,''))); v_now text := to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid,'admin') THEN RAISE EXCEPTION 'Solo un administrador puede cerrar la revisión.' USING ERRCODE='42501'; END IF;
  IF length(v_motivo) < 10 THEN RAISE EXCEPTION 'Indique un motivo de al menos 10 caracteres.' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_e FROM public.kommo_envios WHERE id = p_envio_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Envío no encontrado.' USING ERRCODE='P0002'; END IF;
  IF v_e.respuesta ? 'revision_cerrada' THEN RETURN jsonb_build_object('ok',true,'ya_cerrada',true); END IF;
  IF v_e.estado <> 'error' OR v_e.reintentable THEN RAISE EXCEPTION 'Solo se cierran envíos en error bloqueado (sin reintento automático).' USING ERRCODE='22023'; END IF;
  -- Conserva estado, error, mensaje, intentos y checkpoints; solo añade el cierre y la exclusión persistente.
  UPDATE public.kommo_envios SET respuesta = coalesce(respuesta,'{}'::jsonb)
    || jsonb_build_object(
      'revision_cerrada', jsonb_build_object('motivo',v_motivo,'at',v_now,'user_id',v_uid,'estado_al_cerrar',v_e.estado,'error_code',v_e.respuesta->>'error_code'),
      'no_enviar', jsonb_build_object('motivo','REVISIÓN CERRADA: '||v_motivo,'at',v_now,'user_id',v_uid),
      'manual_log', coalesce(v_e.respuesta->'manual_log','[]'::jsonb) || jsonb_build_array(jsonb_build_object('accion','cerrar_revision','at',v_now,'user_id',v_uid,'motivo',v_motivo)))
  WHERE id = p_envio_id;
  RETURN jsonb_build_object('ok',true,'ya_cerrada',false);
END $$;
REVOKE ALL ON FUNCTION public.cerrar_revision_kommo_envio(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cerrar_revision_kommo_envio(uuid,text) TO authenticated;