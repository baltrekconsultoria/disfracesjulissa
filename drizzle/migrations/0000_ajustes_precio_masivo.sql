CREATE TABLE public.ajustes_precio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  porcentaje numeric NOT NULL,
  direccion text NOT NULL CHECK (direccion IN ('subir','bajar')),
  motivo text,
  cantidad integer NOT NULL DEFAULT 0,
  aplicado_por uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revertido_at timestamptz,
  revertido_por uuid,
  revertidos integer,
  omitidos_revertir integer
);
CREATE TABLE public.ajustes_precio_detalle (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ajuste_id uuid NOT NULL REFERENCES public.ajustes_precio(id),
  disfraz_id uuid NOT NULL REFERENCES public.disfraces(id),
  precio_anterior numeric NOT NULL,
  precio_nuevo numeric NOT NULL
);
CREATE INDEX idx_ajustes_detalle_ajuste ON public.ajustes_precio_detalle(ajuste_id);
CREATE INDEX idx_ajustes_detalle_disfraz ON public.ajustes_precio_detalle(disfraz_id);

GRANT SELECT ON public.ajustes_precio TO authenticated;
GRANT SELECT ON public.ajustes_precio_detalle TO authenticated;
GRANT ALL ON public.ajustes_precio TO service_role;
GRANT ALL ON public.ajustes_precio_detalle TO service_role;
ALTER TABLE public.ajustes_precio ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ajustes_precio_detalle ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins ven ajustes" ON public.ajustes_precio FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins ven detalle ajustes" ON public.ajustes_precio_detalle FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public._factor_ajuste(_pct numeric, _dir text) RETURNS numeric
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
BEGIN
  IF _pct IS NULL OR _pct <= 0 THEN RAISE EXCEPTION 'El porcentaje debe ser mayor que 0.'; END IF;
  IF _dir = 'subir' THEN RETURN 1 + _pct/100;
  ELSIF _dir = 'bajar' THEN
    IF _pct > 100 THEN RAISE EXCEPTION 'No se puede bajar más del 100%%.'; END IF;
    RETURN 1 - _pct/100;
  ELSE RAISE EXCEPTION 'Dirección inválida.'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.previsualizar_ajuste_precio(_porcentaje numeric, _direccion text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE f numeric; r jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Solo un administrador puede ajustar precios.'; END IF;
  f := public._factor_ajuste(_porcentaje, _direccion);
  SELECT jsonb_build_object(
    'cambian', (SELECT count(*) FROM disfraces WHERE activo AND precio_alquiler IS NOT NULL),
    'sin_precio', (SELECT count(*) FROM disfraces WHERE activo AND precio_alquiler IS NULL),
    'ejemplos', COALESCE((SELECT jsonb_agg(e) FROM (
       SELECT sku, nombre, talla, precio_alquiler AS antes, round(precio_alquiler*f,2) AS despues
       FROM disfraces WHERE activo AND precio_alquiler IS NOT NULL ORDER BY sku LIMIT 3) e), '[]'::jsonb)
  ) INTO r;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.aplicar_ajuste_precio(_porcentaje numeric, _direccion text, _motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f numeric; v_id uuid; v_n integer;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Solo un administrador puede ajustar precios.'; END IF;
  f := public._factor_ajuste(_porcentaje, _direccion);
  INSERT INTO ajustes_precio(porcentaje, direccion, motivo, aplicado_por)
  VALUES (_porcentaje, _direccion, NULLIF(upper(trim(_motivo)),''), auth.uid()) RETURNING id INTO v_id;
  INSERT INTO ajustes_precio_detalle(ajuste_id, disfraz_id, precio_anterior, precio_nuevo)
  SELECT v_id, id, precio_alquiler, round(precio_alquiler*f,2)
  FROM disfraces WHERE activo AND precio_alquiler IS NOT NULL FOR UPDATE;
  UPDATE disfraces d SET precio_alquiler = x.precio_nuevo
  FROM ajustes_precio_detalle x WHERE x.ajuste_id = v_id AND x.disfraz_id = d.id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE ajustes_precio SET cantidad = v_n WHERE id = v_id;
  RETURN jsonb_build_object('ajuste_id', v_id, 'cantidad', v_n);
END $$;

CREATE OR REPLACE FUNCTION public.revertir_ajuste_precio(_ajuste_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_total integer; v_n integer;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Solo un administrador puede deshacer ajustes.'; END IF;
  PERFORM 1 FROM ajustes_precio WHERE id = _ajuste_id AND revertido_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Este ajuste no existe o ya fue deshecho.'; END IF;
  SELECT count(*) INTO v_total FROM ajustes_precio_detalle WHERE ajuste_id = _ajuste_id;
  UPDATE disfraces d SET precio_alquiler = x.precio_anterior
  FROM ajustes_precio_detalle x
  WHERE x.ajuste_id = _ajuste_id AND x.disfraz_id = d.id AND d.precio_alquiler = x.precio_nuevo;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE ajustes_precio SET revertido_at = now(), revertido_por = auth.uid(), revertidos = v_n, omitidos_revertir = v_total - v_n
  WHERE id = _ajuste_id;
  RETURN jsonb_build_object('revertidos', v_n, 'omitidos', v_total - v_n);
END $$;

REVOKE EXECUTE ON FUNCTION public.previsualizar_ajuste_precio(numeric,text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.aplicar_ajuste_precio(numeric,text,text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.revertir_ajuste_precio(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.previsualizar_ajuste_precio(numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_ajuste_precio(numeric,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revertir_ajuste_precio(uuid) TO authenticated;