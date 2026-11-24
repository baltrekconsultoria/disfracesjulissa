ALTER TABLE public.ajustes_precio ADD COLUMN IF NOT EXISTS filtros jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public._ajuste_precio_coincide(
  _cat text, _cv text, _subs text[], _temp text,
  _categorias text[], _cat_vest text[], _subcategorias text[], _temporadas text[]
) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT (COALESCE(cardinality(_categorias),0) = 0 OR _cat = ANY(_categorias))
     AND (COALESCE(cardinality(_cat_vest),0) = 0 OR _cv = ANY(_cat_vest))
     AND (COALESCE(cardinality(_subcategorias),0) = 0 OR COALESCE(_subs,'{}') && _subcategorias)
     AND (COALESCE(cardinality(_temporadas),0) = 0 OR _temp = ANY(_temporadas))
$$;

DROP FUNCTION IF EXISTS public.previsualizar_ajuste_precio(numeric, text);
DROP FUNCTION IF EXISTS public.aplicar_ajuste_precio(numeric, text, text);

CREATE FUNCTION public.previsualizar_ajuste_precio(
  _porcentaje numeric, _direccion text,
  _categorias text[] DEFAULT NULL, _cat_vest text[] DEFAULT NULL,
  _subcategorias text[] DEFAULT NULL, _temporadas text[] DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE f numeric; r jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Solo un administrador puede ajustar precios.'; END IF;
  f := public._factor_ajuste(_porcentaje, _direccion);
  WITH sel AS (
    SELECT * FROM disfraces d WHERE d.activo AND public._ajuste_precio_coincide(
      d.categoria::text, d.categoria_vestuario, d.subcategorias, d.temporada,
      _categorias, _cat_vest, _subcategorias, _temporadas)
  )
  SELECT jsonb_build_object(
    'cambian', (SELECT count(*) FROM sel WHERE precio_alquiler IS NOT NULL),
    'sin_precio', (SELECT count(*) FROM sel WHERE precio_alquiler IS NULL),
    'ejemplos', COALESCE((SELECT jsonb_agg(e) FROM (
       SELECT sku, nombre, talla, precio_alquiler AS antes, round(precio_alquiler*f,2) AS despues
       FROM sel WHERE precio_alquiler IS NOT NULL ORDER BY sku LIMIT 3) e), '[]'::jsonb)
  ) INTO r;
  RETURN r;
END $$;

CREATE FUNCTION public.aplicar_ajuste_precio(
  _porcentaje numeric, _direccion text, _motivo text,
  _categorias text[] DEFAULT NULL, _cat_vest text[] DEFAULT NULL,
  _subcategorias text[] DEFAULT NULL, _temporadas text[] DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f numeric; v_id uuid; v_n integer; v_filtros jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Solo un administrador puede ajustar precios.'; END IF;
  f := public._factor_ajuste(_porcentaje, _direccion);
  v_filtros := jsonb_strip_nulls(jsonb_build_object(
    'categorias', NULLIF(_categorias, '{}'), 'categorias_vestuario', NULLIF(_cat_vest, '{}'),
    'subcategorias', NULLIF(_subcategorias, '{}'), 'temporadas', NULLIF(_temporadas, '{}')));
  INSERT INTO ajustes_precio(porcentaje, direccion, motivo, aplicado_por, filtros)
  VALUES (_porcentaje, _direccion, NULLIF(upper(trim(_motivo)),''), auth.uid(), v_filtros) RETURNING id INTO v_id;
  INSERT INTO ajustes_precio_detalle(ajuste_id, disfraz_id, precio_anterior, precio_nuevo)
  SELECT v_id, id, precio_alquiler, round(precio_alquiler*f,2)
  FROM disfraces d WHERE d.activo AND d.precio_alquiler IS NOT NULL
    AND public._ajuste_precio_coincide(d.categoria::text, d.categoria_vestuario, d.subcategorias, d.temporada,
        _categorias, _cat_vest, _subcategorias, _temporadas)
  FOR UPDATE;
  UPDATE disfraces d SET precio_alquiler = x.precio_nuevo
  FROM ajustes_precio_detalle x WHERE x.ajuste_id = v_id AND x.disfraz_id = d.id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE ajustes_precio SET cantidad = v_n WHERE id = v_id;
  RETURN jsonb_build_object('ajuste_id', v_id, 'cantidad', v_n);
END $$;

REVOKE ALL ON FUNCTION public.previsualizar_ajuste_precio(numeric, text, text[], text[], text[], text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.aplicar_ajuste_precio(numeric, text, text, text[], text[], text[], text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.previsualizar_ajuste_precio(numeric, text, text[], text[], text[], text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_ajuste_precio(numeric, text, text, text[], text[], text[], text[]) TO authenticated;