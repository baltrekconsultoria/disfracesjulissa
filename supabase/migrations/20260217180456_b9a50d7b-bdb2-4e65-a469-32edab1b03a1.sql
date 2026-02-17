
-- Validate that ubicacion_id must reference a 'cuarto' type location
CREATE OR REPLACE FUNCTION public.fn_validate_ubicacion_cuarto()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE
  v_tipo ubicacion_tipo;
BEGIN
  IF NEW.ubicacion_id IS NOT NULL THEN
    SELECT tipo INTO v_tipo FROM public.ubicaciones WHERE id = NEW.ubicacion_id;
    IF v_tipo IS NULL THEN
      RAISE EXCEPTION 'Ubicación no encontrada';
    END IF;
    IF v_tipo != 'cuarto' THEN
      RAISE EXCEPTION 'Solo se puede asignar ubicación de tipo CUARTO al disfraz';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER trg_validate_ubicacion_cuarto
  BEFORE INSERT OR UPDATE OF ubicacion_id ON public.disfraces
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_validate_ubicacion_cuarto();
