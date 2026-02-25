
-- Migrate existing 'cuarto' records to 'sector'
UPDATE ubicaciones SET tipo = 'sector' WHERE tipo = 'cuarto';

-- Update validation trigger to accept 'sector' instead of 'cuarto'
CREATE OR REPLACE FUNCTION fn_validate_ubicacion_cuarto()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_tipo ubicacion_tipo;
BEGIN
  IF NEW.ubicacion_id IS NOT NULL THEN
    SELECT tipo INTO v_tipo FROM public.ubicaciones WHERE id = NEW.ubicacion_id;
    IF v_tipo IS NULL THEN
      RAISE EXCEPTION 'Ubicación no encontrada';
    END IF;
    IF v_tipo != 'sector' THEN
      RAISE EXCEPTION 'Solo se puede asignar ubicación de tipo SECTOR al disfraz';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
