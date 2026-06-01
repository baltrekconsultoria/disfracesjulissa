ALTER TABLE public.alquileres
  ADD COLUMN IF NOT EXISTS firma_cliente text,
  ADD COLUMN IF NOT EXISTS firma_cliente_at timestamptz,
  ADD COLUMN IF NOT EXISTS firma_cliente_by uuid;