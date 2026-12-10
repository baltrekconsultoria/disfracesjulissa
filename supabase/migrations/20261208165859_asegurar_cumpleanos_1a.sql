ALTER TABLE public.cliente_cumpleanos ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0);
REVOKE UPDATE ON public.cliente_cumpleanos FROM authenticated;
GRANT UPDATE (dia,mes,actualizado_por) ON public.cliente_cumpleanos TO authenticated;
CREATE OR REPLACE FUNCTION public.fijar_actualizacion_cumpleanos() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
   IF NEW.cliente_id IS DISTINCT FROM OLD.cliente_id THEN RAISE EXCEPTION 'Identidad inmutable' USING ERRCODE='23514'; END IF;
   NEW.revision := OLD.revision + 1;
 ELSE NEW.revision := 1; END IF;
 NEW.actualizado_at := clock_timestamp();
 RETURN NEW;
END $$;
