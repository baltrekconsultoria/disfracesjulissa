CREATE TABLE public.drive_folders_default (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url text NOT NULL UNIQUE,
  label text,
  orden integer NOT NULL DEFAULT 0,
  activo boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.drive_folders_default TO authenticated;
GRANT ALL ON public.drive_folders_default TO service_role;

ALTER TABLE public.drive_folders_default ENABLE ROW LEVEL SECURITY;

CREATE POLICY "drive_folders_default_select_auth"
ON public.drive_folders_default FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "drive_folders_default_insert_admin"
ON public.drive_folders_default FOR INSERT
TO authenticated
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "drive_folders_default_update_admin"
ON public.drive_folders_default FOR UPDATE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "drive_folders_default_delete_admin"
ON public.drive_folders_default FOR DELETE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER update_drive_folders_default_updated_at
BEFORE UPDATE ON public.drive_folders_default
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();