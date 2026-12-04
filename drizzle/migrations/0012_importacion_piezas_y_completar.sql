CREATE OR REPLACE FUNCTION public.importar_disfraces(_archivo text, _filas jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_imp uuid;
  v_row jsonb;
  v_errores jsonb := '[]'::jsonb;
  v_skus jsonb := '[]'::jsonb;
  v_id uuid; v_sku text; v_ub uuid; v_cat text; v_tal text; v_tem text;
  v_piezas int := 0; v_np int;
BEGIN
  IF v_uid IS NULL OR NOT public.has_permission(v_uid, 'inventario', 'write') THEN
    RAISE EXCEPTION 'No tienes permiso para importar inventario.';
  END IF;
  IF jsonb_typeof(_filas) <> 'array' OR jsonb_array_length(_filas) = 0 THEN
    RAISE EXCEPTION 'El archivo no tiene filas para importar.';
  END IF;
  IF jsonb_array_length(_filas) > 1000 THEN
    RAISE EXCEPTION 'Máximo 1000 disfraces por archivo.';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(_filas) LOOP
    v_cat := v_row->>'categoria'; v_tal := nullif(v_row->>'talla',''); v_tem := nullif(v_row->>'temporada','');
    IF coalesce(trim(v_row->>'nombre'),'') = '' THEN
      v_errores := v_errores || jsonb_build_object('fila', v_row->'fila', 'error', 'Falta el nombre');
    END IF;
    IF v_cat IS NULL OR NOT (v_cat = ANY (enum_range(NULL::disfraz_categoria)::text[])) THEN
      v_errores := v_errores || jsonb_build_object('fila', v_row->'fila', 'error', 'Categoría no válida');
    END IF;
    IF v_tal IS NULL OR NOT EXISTS (SELECT 1 FROM taxonomias WHERE tipo='talla' AND activo AND upper(valor)=upper(v_tal)) THEN
      v_errores := v_errores || jsonb_build_object('fila', v_row->'fila', 'error', 'Talla no válida');
    END IF;
    IF v_tem IS NOT NULL AND NOT EXISTS (SELECT 1 FROM taxonomias WHERE tipo='temporada' AND activo AND upper(valor)=upper(v_tem)) THEN
      v_errores := v_errores || jsonb_build_object('fila', v_row->'fila', 'error', 'Temporada no válida');
    END IF;
    IF nullif(v_row->>'ubicacion_id','') IS NOT NULL THEN
      v_ub := (v_row->>'ubicacion_id')::uuid;
      IF NOT EXISTS (SELECT 1 FROM ubicaciones u WHERE u.id=v_ub AND u.activo)
         OR EXISTS (SELECT 1 FROM ubicaciones c WHERE c.parent_id=v_ub AND c.activo) THEN
        v_errores := v_errores || jsonb_build_object('fila', v_row->'fila', 'error', 'Ubicación no válida (debe ser la última del árbol y activa)');
      END IF;
    END IF;
    IF (v_row->>'precio') IS NOT NULL AND (v_row->>'precio')::numeric < 0 THEN
      v_errores := v_errores || jsonb_build_object('fila', v_row->'fila', 'error', 'Precio negativo');
    END IF;
    IF v_row ? 'piezas' AND jsonb_typeof(v_row->'piezas') <> 'array' THEN
      v_errores := v_errores || jsonb_build_object('fila', v_row->'fila', 'error', 'Piezas no válidas');
    ELSIF jsonb_array_length(coalesce(v_row->'piezas','[]'::jsonb)) > 30 THEN
      v_errores := v_errores || jsonb_build_object('fila', v_row->'fila', 'error', 'Máximo 30 piezas por disfraz');
    ELSIF EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(v_row->'piezas','[]'::jsonb)) p
                  WHERE trim(p) = '' OR length(trim(p)) > 80) THEN
      v_errores := v_errores || jsonb_build_object('fila', v_row->'fila', 'error', 'Nombre de pieza vacío o mayor a 80 caracteres');
    END IF;
  END LOOP;

  IF jsonb_array_length(v_errores) > 0 THEN
    RETURN jsonb_build_object('ok', false, 'errores', v_errores);
  END IF;

  INSERT INTO importaciones_inventario (archivo, total_filas, importado_por)
  VALUES (left(_archivo, 200), jsonb_array_length(_filas), v_uid) RETURNING id INTO v_imp;

  FOR v_row IN SELECT * FROM jsonb_array_elements(_filas) LOOP
    INSERT INTO disfraces (nombre, categoria, genero, talla, temporada, subcategorias, subcategoria,
      categoria_vestuario, ubicacion_id, precio_alquiler, condicion_general, estado_alquiler, created_by, importacion_id, sku)
    VALUES (
      upper(trim(v_row->>'nombre')),
      (v_row->>'categoria')::disfraz_categoria,
      coalesce(nullif(v_row->>'genero',''),'adulto')::disfraz_genero,
      upper(v_row->>'talla'),
      upper(nullif(v_row->>'temporada','')),
      coalesce(ARRAY(SELECT upper(trim(x)) FROM jsonb_array_elements_text(coalesce(v_row->'subcategorias','[]'::jsonb)) x WHERE trim(x)<>''), '{}'),
      upper(nullif(v_row->'subcategorias'->>0,'')),
      upper(nullif(v_row->>'categoria_vestuario','')),
      nullif(v_row->>'ubicacion_id','')::uuid,
      (v_row->>'precio')::numeric,
      'nuevo', 'nuevo', v_uid, v_imp, ''
    ) RETURNING id, sku INTO v_id, v_sku;

    INSERT INTO piezas (disfraz_id, nombre_pieza, estado_pieza, orden)
    SELECT v_id, upper(trim(p.val)), 'ok', p.ord - 1
    FROM jsonb_array_elements_text(coalesce(v_row->'piezas','[]'::jsonb)) WITH ORDINALITY AS p(val, ord);
    GET DIAGNOSTICS v_np = ROW_COUNT;
    v_piezas := v_piezas + v_np;

    v_skus := v_skus || jsonb_build_object('fila', v_row->'fila', 'id', v_id, 'sku', v_sku, 'piezas', v_np);
  END LOOP;

  UPDATE importaciones_inventario SET creados = jsonb_array_length(v_skus) WHERE id = v_imp;
  RETURN jsonb_build_object('ok', true, 'importacion_id', v_imp, 'creados', v_skus, 'piezas', v_piezas);
END $$;
REVOKE EXECUTE ON FUNCTION public.importar_disfraces(text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.importar_disfraces(text, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.completar_disfraces_masivo(_ids uuid[], _ubicacion_id uuid, _piezas text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ub int := 0; v_pz int := 0; v_omit int := 0; v_n int;
  v_piezas text[] := ARRAY(SELECT upper(trim(p)) FROM unnest(coalesce(_piezas, '{}')) p WHERE trim(p) <> '');
  v_validos uuid[];
BEGIN
  IF v_uid IS NULL OR NOT public.has_permission(v_uid, 'inventario', 'write') THEN
    RAISE EXCEPTION 'No tienes permiso para editar inventario.';
  END IF;
  IF coalesce(array_length(_ids, 1), 0) = 0 THEN RAISE EXCEPTION 'Selecciona al menos un disfraz.'; END IF;
  IF array_length(_ids, 1) > 1000 THEN RAISE EXCEPTION 'Máximo 1000 disfraces por vez.'; END IF;
  IF _ubicacion_id IS NULL AND coalesce(array_length(v_piezas, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Elige una ubicación o al menos una pieza.';
  END IF;
  IF coalesce(array_length(v_piezas, 1), 0) > 30 THEN RAISE EXCEPTION 'Máximo 30 piezas por disfraz.'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_piezas) p WHERE length(p) > 80) THEN RAISE EXCEPTION 'Nombre de pieza muy largo.'; END IF;
  IF _ubicacion_id IS NOT NULL AND (
       NOT EXISTS (SELECT 1 FROM ubicaciones u WHERE u.id=_ubicacion_id AND u.activo)
       OR EXISTS (SELECT 1 FROM ubicaciones c WHERE c.parent_id=_ubicacion_id AND c.activo)) THEN
    RAISE EXCEPTION 'La ubicación debe existir, estar activa y ser la última del árbol.';
  END IF;

  -- Solo disfraces nuevos, activos y sin ninguna actividad.
  v_validos := ARRAY(
    SELECT d.id FROM disfraces d WHERE d.id = ANY(_ids) AND d.activo AND d.estado_alquiler = 'nuevo'
      AND NOT EXISTS (SELECT 1 FROM alquileres a WHERE a.disfraz_id=d.id)
      AND NOT EXISTS (SELECT 1 FROM movimientos m WHERE m.disfraz_id=d.id)
      AND NOT EXISTS (SELECT 1 FROM ordenes_lavanderia l WHERE l.disfraz_id=d.id)
      AND NOT EXISTS (SELECT 1 FROM ordenes_taller t WHERE t.disfraz_id=d.id)
      AND NOT EXISTS (SELECT 1 FROM traslados tr WHERE tr.disfraz_id=d.id)
      AND NOT EXISTS (SELECT 1 FROM transferencia_items ti WHERE ti.disfraz_id=d.id));
  v_omit := array_length(_ids, 1) - coalesce(array_length(v_validos, 1), 0);

  IF _ubicacion_id IS NOT NULL THEN
    UPDATE disfraces SET ubicacion_id = _ubicacion_id
    WHERE id = ANY(v_validos) AND ubicacion_id IS DISTINCT FROM _ubicacion_id;
    GET DIAGNOSTICS v_ub = ROW_COUNT;
  END IF;

  IF coalesce(array_length(v_piezas, 1), 0) > 0 THEN
    INSERT INTO piezas (disfraz_id, nombre_pieza, estado_pieza, orden)
    SELECT d.id, p.val, 'ok', p.ord - 1
    FROM unnest(v_validos) AS d(id)
    CROSS JOIN unnest(v_piezas) WITH ORDINALITY AS p(val, ord)
    WHERE NOT EXISTS (SELECT 1 FROM piezas x WHERE x.disfraz_id = d.id);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_pz := v_n;
  END IF;

  RETURN jsonb_build_object('ok', true, 'ubicaciones', v_ub, 'piezas', v_pz, 'omitidos', v_omit);
END $$;
REVOKE EXECUTE ON FUNCTION public.completar_disfraces_masivo(uuid[], uuid, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.completar_disfraces_masivo(uuid[], uuid, text[]) TO authenticated, service_role;