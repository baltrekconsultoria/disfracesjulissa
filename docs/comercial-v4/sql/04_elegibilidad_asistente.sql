-- Comercial V4 — Elegibilidad de promociones para el asistente (solo lectura).
-- Usa EXACTAMENTE la misma base que crear_contrato_transaccional: fecha America/Lima,
-- categoría de _clasificacion_comercial_base, motivo de _promocion_motivo y el mismo cálculo de descuento.
-- No devuelve la categoría: solo elegibilidad, motivo e importes. No escribe nada.
CREATE OR REPLACE FUNCTION public.elegibilidad_promociones_cliente(p_cliente uuid, p_importe numeric)
RETURNS TABLE(promocion_id uuid, nombre text, tipo text, version integer, elegible boolean, motivo text,
              importe_original numeric, descuento numeric, total numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _hoy date := (now() AT TIME ZONE 'America/Lima')::date;
        _cat text; _orig numeric(10,2); _p public.promociones; _m text; _d numeric(10,2);
BEGIN
  IF _uid IS NULL OR NOT public.is_active_staff(_uid) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  IF p_cliente IS NULL THEN RAISE EXCEPTION 'Cliente requerido' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clientes WHERE id = p_cliente AND activo) THEN
    RAISE EXCEPTION 'Cliente inexistente o archivado' USING ERRCODE = '22023'; END IF;
  _orig := round(greatest(coalesce(p_importe, 0), 0), 2);
  SELECT b.categoria INTO _cat FROM public._clasificacion_comercial_base(_hoy, ARRAY[p_cliente]) b;
  FOR _p IN SELECT * FROM public.promociones WHERE activo ORDER BY nombre LOOP
    _m := public._promocion_motivo(_p, p_cliente, _hoy, _cat);
    _d := CASE WHEN _m IS NULL THEN least(_orig, round(CASE WHEN _p.descuento_tipo = 'porcentaje' THEN _orig * _p.descuento_valor / 100 ELSE _p.descuento_valor END, 2)) ELSE 0 END;
    promocion_id := _p.id; nombre := _p.nombre; tipo := _p.tipo; version := _p.version;
    elegible := _m IS NULL; motivo := _m; importe_original := _orig; descuento := _d; total := _orig - _d;
    RETURN NEXT;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.elegibilidad_promociones_cliente(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.elegibilidad_promociones_cliente(uuid, numeric) TO authenticated;
