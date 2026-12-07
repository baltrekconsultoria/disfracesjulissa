-- PostgreSQL image does not start the Storage service or install its migrations.
-- Only the column required by repository DDL is supplied; not platform parity.
ALTER TABLE storage.buckets ADD COLUMN IF NOT EXISTS public boolean NOT NULL DEFAULT false;
