-- Synthetic-only extensions for the V5 execution tests.
ALTER TABLE public.clientes ADD COLUMN kommo_contact_id bigint;
ALTER TABLE public.promociones ADD COLUMN activo boolean NOT NULL DEFAULT false, ADD COLUMN vigencia_fin date, ADD COLUMN version integer NOT NULL DEFAULT 1;
CREATE TABLE public.app_internal_config(key text PRIMARY KEY,value text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.t_categoria(cliente_id uuid PRIMARY KEY,categoria text);
CREATE FUNCTION public.clasificacion_comercial_clientes(p_fecha date,p_ids uuid[] DEFAULT NULL) RETURNS TABLE(cliente_id uuid,categoria text)
 LANGUAGE sql STABLE AS $$ SELECT cliente_id,categoria FROM public.t_categoria WHERE p_ids IS NULL OR cliente_id=ANY(p_ids) $$;
