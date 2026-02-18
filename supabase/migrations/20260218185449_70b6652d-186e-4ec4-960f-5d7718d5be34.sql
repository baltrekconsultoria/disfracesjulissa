
-- 1. Add created_by column to disfraces
ALTER TABLE public.disfraces ADD COLUMN created_by uuid REFERENCES auth.users(id);

-- 2. Fix audit trigger to capture auth.uid()
CREATE OR REPLACE FUNCTION public.fn_audit_trigger()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES (TG_TABLE_NAME, NEW.id, 'CREATE', NULL, to_jsonb(NEW), auth.uid());
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.activo = true AND NEW.activo = false THEN
      INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
      VALUES (TG_TABLE_NAME, NEW.id, 'SOFT_DELETE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
    ELSE
      INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
      VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$function$;

-- 3. Fix piezas audit trigger
CREATE OR REPLACE FUNCTION public.fn_audit_piezas_trigger()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('piezas', NEW.id, 'CREATE', NULL, to_jsonb(NEW), auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('piezas', NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
  END IF;
  RETURN NEW;
END;
$function$;
