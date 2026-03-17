
-- Fix trigger to use NEW.activo directly instead of querying the table
CREATE OR REPLACE FUNCTION public.trg_recompute_estado_disfraces()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.activo = false THEN
    NEW.estado_general := 'baja';
  ELSE
    IF EXISTS (SELECT 1 FROM piezas WHERE disfraz_id = NEW.id AND estado_pieza IN ('dañado', 'perdido')) THEN
      NEW.estado_general := 'incompleto';
    ELSIF EXISTS (SELECT 1 FROM piezas WHERE disfraz_id = NEW.id AND estado_pieza = 'en_reparacion') THEN
      NEW.estado_general := 'no_disponible';
    ELSE
      NEW.estado_general := 'disponible';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
