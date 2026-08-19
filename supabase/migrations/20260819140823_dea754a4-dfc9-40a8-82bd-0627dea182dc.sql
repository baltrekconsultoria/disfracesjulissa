ALTER TABLE public.kommo_envios
  ADD COLUMN IF NOT EXISTS proximo_intento_at timestamptz,
  ADD COLUMN IF NOT EXISTS mensaje_usuario text,
  ADD COLUMN IF NOT EXISTS reintentable boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_kommo_envios_retry
  ON public.kommo_envios (estado, reintentable, proximo_intento_at);

CREATE TABLE IF NOT EXISTS public.app_internal_config (
  key text PRIMARY KEY,
  value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.app_internal_config TO service_role;

ALTER TABLE public.app_internal_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "internal config service only" ON public.app_internal_config;
CREATE POLICY "internal config service only"
  ON public.app_internal_config
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

INSERT INTO public.app_internal_config (key, value)
VALUES ('kommo_cron_token', encode(gen_random_bytes(24), 'hex'))
ON CONFLICT (key) DO NOTHING;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $$
DECLARE
  v_token text;
BEGIN
  SELECT value INTO v_token FROM public.app_internal_config WHERE key = 'kommo_cron_token';

  PERFORM cron.unschedule('kommo-retry-queue')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'kommo-retry-queue');

  PERFORM cron.schedule(
    'kommo-retry-queue',
    '*/15 * * * *',
    format($cron$
      SELECT net.http_post(
        url := 'https://tnaivhxvihivwlwwzcyv.supabase.co/functions/v1/kommo-retry-queue',
        headers := jsonb_build_object('Content-Type','application/json','x-cron-token',%L),
        body := '{}'::jsonb,
        timeout_milliseconds := 55000
      );
    $cron$, v_token)
  );
END $$;