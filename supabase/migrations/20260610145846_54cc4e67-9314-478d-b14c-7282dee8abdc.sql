
ALTER TABLE public.alquileres
  ADD COLUMN IF NOT EXISTS firma_recibi text,
  ADD COLUMN IF NOT EXISTS firma_recibi_at timestamptz,
  ADD COLUMN IF NOT EXISTS firma_recibi_by uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS recoge_nombre text,
  ADD COLUMN IF NOT EXISTS recoge_doc_tipo text,
  ADD COLUMN IF NOT EXISTS recoge_doc_numero text,
  ADD COLUMN IF NOT EXISTS recoge_relacion text,
  ADD COLUMN IF NOT EXISTS garantia_titular_nombre text,
  ADD COLUMN IF NOT EXISTS garantia_titular_relacion text;
