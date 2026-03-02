-- Drop the incompatible generic audit trigger from alquileres
DROP TRIGGER IF EXISTS trg_audit_alquileres ON public.alquileres;

-- Create a specific audit trigger function for alquileres (no activo field)
CREATE OR REPLACE FUNCTION public.fn_audit_alquileres_trigger()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('alquileres', NEW.id, 'CREATE', NULL, to_jsonb(NEW), auth.uid());
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('alquileres', NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

-- Re-attach the trigger
CREATE TRIGGER trg_audit_alquileres
AFTER INSERT OR UPDATE ON public.alquileres
FOR EACH ROW
EXECUTE FUNCTION public.fn_audit_alquileres_trigger();