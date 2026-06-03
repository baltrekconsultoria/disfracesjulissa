ALTER TABLE public.disfraz_fotos DROP CONSTRAINT IF EXISTS disfraz_fotos_drive_file_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS disfraz_fotos_drive_file_disfraz_uniq
  ON public.disfraz_fotos (drive_file_id, disfraz_id)
  WHERE drive_file_id IS NOT NULL;