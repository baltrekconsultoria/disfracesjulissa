ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS acepta_datos_personales boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS acepta_datos_personales_at timestamptz,
  ADD COLUMN IF NOT EXISTS acepta_datos_personales_version text;