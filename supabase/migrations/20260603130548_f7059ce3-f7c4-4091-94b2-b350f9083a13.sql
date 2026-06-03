
-- Tabla de jobs para sincronización de fotos desde Google Drive
CREATE TABLE public.drive_sync_jobs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  status text NOT NULL DEFAULT 'pending',
  folder_urls text[] NOT NULL DEFAULT '{}',
  total integer NOT NULL DEFAULT 0,
  processed integer NOT NULL DEFAULT 0,
  matched integer NOT NULL DEFAULT 0,
  skipped_ambiguous integer NOT NULL DEFAULT 0,
  skipped_has_photo integer NOT NULL DEFAULT 0,
  not_found integer NOT NULL DEFAULT 0,
  errors integer NOT NULL DEFAULT 0,
  log jsonb NOT NULL DEFAULT '[]'::jsonb,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

GRANT SELECT, INSERT, UPDATE ON public.drive_sync_jobs TO authenticated;
GRANT ALL ON public.drive_sync_jobs TO service_role;

ALTER TABLE public.drive_sync_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "drive_sync_jobs_select_own_or_admin"
ON public.drive_sync_jobs FOR SELECT TO authenticated
USING (user_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "drive_sync_jobs_insert_staff"
ON public.drive_sync_jobs FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'inventario', 'write'))
);

CREATE POLICY "drive_sync_jobs_update_own_or_admin"
ON public.drive_sync_jobs FOR UPDATE TO authenticated
USING (user_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER tg_drive_sync_jobs_updated_at
BEFORE UPDATE ON public.drive_sync_jobs
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_drive_sync_jobs_user_created ON public.drive_sync_jobs(user_id, created_at DESC);
