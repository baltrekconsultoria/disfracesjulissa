-- Update validation trigger to allow any leaf node (no children) instead of only 'sector'
CREATE OR REPLACE FUNCTION public.fn_validate_ubicacion_cuarto()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_has_children boolean;
BEGIN
  IF NEW.ubicacion_id IS NOT NULL THEN
    -- Check if the ubicacion exists and is active
    IF NOT EXISTS (SELECT 1 FROM public.ubicaciones WHERE id = NEW.ubicacion_id AND activo = true) THEN
      RAISE EXCEPTION 'Ubicación no encontrada o inactiva';
    END IF;
    -- Check if it's a leaf node (no active children)
    SELECT EXISTS (
      SELECT 1 FROM public.ubicaciones WHERE parent_id = NEW.ubicacion_id AND activo = true
    ) INTO v_has_children;
    IF v_has_children THEN
      RAISE EXCEPTION 'Solo se puede asignar ubicación de último nivel (sin subniveles) al disfraz';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;