
-- 1. Update trigger to also create TEMPORAL sector
CREATE OR REPLACE FUNCTION public.fn_auto_create_en_transito()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.tipo = 'almacen' AND NEW.parent_id IS NULL THEN
    INSERT INTO public.ubicaciones (parent_id, tipo, nombre, es_sistema, activo)
    VALUES (NEW.id, 'sector'::ubicacion_tipo, 'EN TRÁNSITO', true, true)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.ubicaciones (parent_id, tipo, nombre, es_sistema, activo)
    VALUES (NEW.id, 'sector'::ubicacion_tipo, 'TEMPORAL', false, true)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

-- 2. Backfill TEMPORAL for existing warehouses
INSERT INTO public.ubicaciones (parent_id, tipo, nombre, es_sistema, activo)
SELECT a.id, 'sector'::ubicacion_tipo, 'TEMPORAL', false, true
FROM public.ubicaciones a
WHERE a.tipo = 'almacen'
  AND a.parent_id IS NULL
  AND a.activo = true
  AND NOT EXISTS (
    SELECT 1 FROM public.ubicaciones t
    WHERE t.parent_id = a.id AND t.nombre = 'TEMPORAL'
  );
