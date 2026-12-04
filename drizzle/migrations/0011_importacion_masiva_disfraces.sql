CREATE TABLE public.importaciones_inventario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  archivo text NOT NULL,
  total_filas integer NOT NULL DEFAULT 0,
  creados integer NOT NULL DEFAULT 0,
  estado text NOT NULL DEFAULT 'completada' CHECK (estado IN ('completada','revertida')),
  importado_por uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revertido_at timestamptz,
  revertido_por uuid
);
GRANT SELECT ON public.importaciones_inventario TO authenticated;
GRANT ALL ON public.importaciones_inventario TO service_role;
ALTER TABLE public.importaciones_inventario ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff con inventario puede ver importaciones" ON public.importaciones_inventario
  FOR SELECT TO authenticated USING ((select public.has_permission((select auth.uid()), 'inventario', 'read')));
CREATE INDEX importaciones_inventario_created_idx ON public.importaciones_inventario (created_at DESC);

ALTER TABLE public.disfraces ADD COLUMN importacion_id uuid REFERENCES public.importaciones_inventario(id);
CREATE INDEX disfraces_importacion_id_idx ON public.disfraces (importacion_id) WHERE importacion_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.importar_disfraces(_archivo text, _filas jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_imp uuid;
  v_row jsonb;
  v_i int := 0;
  v_errores jsonb := '[]'::jsonb;
  v_skus jsonb := '[]'::jsonb;
  v_id uuid; v_sku text; v_ub uuid; v_cat text; v_tal text; v_tem text;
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
    v_i := v_i + 1;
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
    v_skus := v_skus || jsonb_build_object('fila', v_row->'fila', 'id', v_id, 'sku', v_sku);
  END LOOP;

  UPDATE importaciones_inventario SET creados = jsonb_array_length(v_skus) WHERE id = v_imp;
  RETURN jsonb_build_object('ok', true, 'importacion_id', v_imp, 'creados', v_skus);
END $$;
REVOKE EXECUTE ON FUNCTION public.importar_disfraces(text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.importar_disfraces(text, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.revertir_importacion(_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_n int;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Solo un administrador puede deshacer una importación.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM importaciones_inventario WHERE id=_id AND estado='completada') THEN
    RAISE EXCEPTION 'La importación no existe o ya fue revertida.';
  END IF;
  IF EXISTS (SELECT 1 FROM disfraces d WHERE d.importacion_id=_id AND (
       d.estado_alquiler <> 'nuevo' OR NOT d.activo
       OR EXISTS (SELECT 1 FROM alquileres a WHERE a.disfraz_id=d.id)
       OR EXISTS (SELECT 1 FROM movimientos m WHERE m.disfraz_id=d.id)
       OR EXISTS (SELECT 1 FROM ordenes_lavanderia l WHERE l.disfraz_id=d.id)
       OR EXISTS (SELECT 1 FROM ordenes_taller t WHERE t.disfraz_id=d.id)
       OR EXISTS (SELECT 1 FROM traslados tr WHERE tr.disfraz_id=d.id)
       OR EXISTS (SELECT 1 FROM transferencia_items ti WHERE ti.disfraz_id=d.id))) THEN
    RAISE EXCEPTION 'No se puede deshacer: algún disfraz de esta importación ya tuvo actividad.';
  END IF;
  UPDATE disfraces SET activo=false, deactivated_at=now(), deactivated_reason='IMPORTACIÓN REVERTIDA'
  WHERE importacion_id=_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE importaciones_inventario SET estado='revertida', revertido_at=now(), revertido_por=v_uid WHERE id=_id;
  RETURN jsonb_build_object('ok', true, 'dados_de_baja', v_n);
END $$;
REVOKE EXECUTE ON FUNCTION public.revertir_importacion(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.revertir_importacion(uuid) TO authenticated, service_role;