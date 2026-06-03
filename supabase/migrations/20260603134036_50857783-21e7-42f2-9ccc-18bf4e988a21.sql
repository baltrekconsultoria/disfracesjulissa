ALTER TABLE public.drive_sync_jobs
  ADD COLUMN IF NOT EXISTS pending_files jsonb NOT NULL DEFAULT '[]'::jsonb;