\set ON_ERROR_STOP on
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'alquileres_cliente_id_fkey') THEN
    RAISE EXCEPTION 'Missing alquileres cliente FK';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'contratos_cliente_id_fkey') THEN
    RAISE EXCEPTION 'Missing contratos cliente FK';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                 WHERE n.nspname='public' AND c.relname='app_internal_config' AND c.relrowsecurity) THEN
    RAISE EXCEPTION 'RLS disabled on app_internal_config';
  END IF;
END $$;
-- Some historical migrations register a job. The database process was started
-- with cron.launch_active_jobs=off and the container has no network or ports.
SELECT jobname, active FROM cron.job;
