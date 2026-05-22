
-- Count usage of a taxonomia value across relevant tables
CREATE OR REPLACE FUNCTION public.taxonomia_usage_count(_tipo text, _valor text, _parent text)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  IF _tipo IN ('categoria_vestuario','categoria_muneco') THEN
    SELECT count(*) INTO v_count FROM disfraces WHERE categoria_vestuario = _valor;
  ELSIF _tipo IN ('subcategoria_vestuario','subcategoria_muneco') THEN
    SELECT count(*) INTO v_count FROM disfraces
      WHERE subcategoria = _valor OR _valor = ANY(subcategorias);
  ELSIF _tipo = 'temporada' THEN
    SELECT count(*) INTO v_count FROM disfraces WHERE temporada = _valor;
  ELSIF _tipo = 'talla' THEN
    IF _parent IS NOT NULL THEN
      SELECT count(*) INTO v_count FROM disfraces
        WHERE talla = _valor AND genero::text = _parent;
    ELSE
      SELECT count(*) INTO v_count FROM disfraces WHERE talla = _valor;
    END IF;
  ELSIF _tipo = 'pieza' THEN
    SELECT count(*) INTO v_count FROM piezas WHERE nombre_pieza = _valor;
  ELSIF _tipo = 'tipo_lavado' THEN
    SELECT count(*) INTO v_count FROM ordenes_lavanderia WHERE tipo_lavado = _valor;
  ELSE
    v_count := 0;
  END IF;
  RETURN v_count;
END;
$$;

-- Safe delete: only admins, only if usage = 0
CREATE OR REPLACE FUNCTION public.delete_taxonomia_safe(_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row taxonomias%ROWTYPE;
  v_count integer;
BEGIN
  IF NOT has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'No autorizado: se requiere rol admin';
  END IF;

  SELECT * INTO v_row FROM taxonomias WHERE id = _id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('deleted', false, 'count', 0, 'reason', 'not_found');
  END IF;

  v_count := public.taxonomia_usage_count(v_row.tipo, v_row.valor, v_row.parent_valor);

  IF v_count > 0 THEN
    RETURN jsonb_build_object('deleted', false, 'count', v_count);
  END IF;

  DELETE FROM taxonomias WHERE id = _id;
  RETURN jsonb_build_object('deleted', true, 'count', 0);
END;
$$;
