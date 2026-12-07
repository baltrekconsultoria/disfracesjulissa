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
DO $$ BEGIN
  IF EXISTS (SELECT FROM cron.job) THEN RAISE EXCEPTION 'QA must not register cron jobs'; END IF;
END $$;
