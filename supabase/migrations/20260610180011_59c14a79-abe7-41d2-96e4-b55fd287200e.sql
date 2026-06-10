ALTER TABLE public.alquileres
  ADD COLUMN IF NOT EXISTS garantia_titular_doc_tipo TEXT,
  ADD COLUMN IF NOT EXISTS garantia_titular_doc_numero TEXT;