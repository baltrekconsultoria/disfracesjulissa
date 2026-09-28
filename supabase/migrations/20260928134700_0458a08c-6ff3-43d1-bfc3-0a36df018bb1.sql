CREATE OR REPLACE FUNCTION public.corregir_identidad_contrato(_numero_contrato text, _nombre text, _dni text, _telefono text, _direccion text, _motivo text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); v_antes jsonb; v_despues jsonb; v_sellado timestamptz; v_cliente uuid; v_admin boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sesión requerida'; END IF;
  v_admin := public.has_role(v_uid, 'admin'::public.app_role);
  IF length(btrim(coalesce(_motivo, ''))) < 10 THEN RAISE EXCEPTION 'El motivo debe tener al menos 10 caracteres'; END IF;
  IF btrim(coalesce(_nombre, '')) = '' THEN RAISE EXCEPTION 'El nombre es obligatorio'; END IF;
  SELECT to_jsonb(c), c.sellado_at, c.cliente_id INTO v_antes, v_sellado, v_cliente FROM public.contratos c WHERE c.numero_contrato = _numero_contrato FOR UPDATE;
  IF v_antes IS NULL THEN RAISE EXCEPTION 'Contrato no encontrado'; END IF;
  IF NOT v_admin THEN
    IF NOT public.has_permission(v_uid, 'alquileres', 'write') THEN RAISE EXCEPTION 'No tiene permiso para corregir contratos'; END IF;
    IF v_sellado IS NOT NULL AND v_sellado < now() - interval '24 hours' THEN RAISE EXCEPTION 'Pasaron más de 24 horas desde la firma: solo Administración puede corregir'; END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.alquileres a WHERE a.numero_contrato = _numero_contrato AND a.estado <> 'anulado') THEN
    RAISE EXCEPTION 'El contrato está anulado y no se puede corregir'; END IF;
  PERFORM set_config('app.correccion_legal_contrato', 'on', true);
  UPDATE public.contratos SET
    cliente_nombre_snapshot = upper(btrim(_nombre)), cliente_dni_snapshot = nullif(upper(regexp_replace(coalesce(_dni,''), '\s', '', 'g')), ''),
    cliente_telefono_snapshot = nullif(btrim(_telefono), ''), cliente_direccion_snapshot = upper(nullif(btrim(_direccion), '')),
    snapshot_origen = 'CORRECCION_LEGAL', snapshot_confianza = 'ALTA', updated_at = now()
  WHERE numero_contrato = _numero_contrato;
  UPDATE public.clientes SET nombre = upper(btrim(_nombre)),
    dni = nullif(upper(regexp_replace(coalesce(_dni,''), '\s', '', 'g')), ''),
    telefono = nullif(btrim(_telefono), ''), direccion = upper(nullif(btrim(_direccion), '')), updated_at = now()
  WHERE id = v_cliente;
  SELECT to_jsonb(c) INTO v_despues FROM public.contratos c WHERE c.numero_contrato = _numero_contrato;
  INSERT INTO public.contrato_correcciones(numero_contrato, motivo, antes, despues, corregido_por)
  VALUES (_numero_contrato, upper(btrim(_motivo)), v_antes, v_despues, v_uid);
  RETURN jsonb_build_object('numero_contrato', _numero_contrato, 'corregido', true);
END; $function$;
REVOKE ALL ON FUNCTION public.corregir_identidad_contrato(text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.corregir_identidad_contrato(text,text,text,text,text,text) TO authenticated, service_role;