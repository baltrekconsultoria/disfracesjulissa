-- Fix audit trigger for ordenes_lavanderia (no activo field)
DROP TRIGGER IF EXISTS trg_audit_ordenes_lavanderia ON public.ordenes_lavanderia;

CREATE OR REPLACE FUNCTION public.fn_audit_ordenes_lavanderia_trigger()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('ordenes_lavanderia', NEW.id, 'CREATE', NULL, to_jsonb(NEW), auth.uid());
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('ordenes_lavanderia', NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_audit_ordenes_lavanderia
AFTER INSERT OR UPDATE ON public.ordenes_lavanderia
FOR EACH ROW
EXECUTE FUNCTION public.fn_audit_ordenes_lavanderia_trigger();

-- Fix audit trigger for ordenes_taller (no activo field)
DROP TRIGGER IF EXISTS trg_audit_ordenes_taller ON public.ordenes_taller;

CREATE OR REPLACE FUNCTION public.fn_audit_ordenes_taller_trigger()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('ordenes_taller', NEW.id, 'CREATE', NULL, to_jsonb(NEW), auth.uid());
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('ordenes_taller', NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_audit_ordenes_taller
AFTER INSERT OR UPDATE ON public.ordenes_taller
FOR EACH ROW
EXECUTE FUNCTION public.fn_audit_ordenes_taller_trigger();