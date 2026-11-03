-- Preparación únicamente: esta migración NO crea ni activa cron jobs.
-- La activación posterior autorizada debe crear un job separado que invoque
-- kommo-process-devoluciones con x-cron-token y respete este control.
CREATE TABLE public.kommo_devolucion_scheduler_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  estado text NOT NULL CHECK (estado IN ('iniciado', 'completado', 'error', 'omitido')),
  detalle jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.kommo_devolucion_scheduler_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kommo_devolucion_scheduler_runs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.kommo_devolucion_scheduler_runs TO service_role;

-- Lease recuperable: la recuperación sólo libera el scheduler; los efectos
-- remotos continúan protegidos por el fence de la outbox y se reconcilian por GET.
CREATE OR REPLACE FUNCTION public.iniciar_kommo_devolucion_scheduler_run(p_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_control jsonb;
  v_run uuid;
  v_worker jsonb;
  v_max_run_seconds integer;
  v_stale_run uuid;
BEGIN
  SELECT value::jsonb INTO v_control
  FROM public.app_internal_config
  WHERE key = 'kommo_devolucion_scheduler'
  FOR UPDATE;
  IF COALESCE((v_control->>'habilitado')::boolean, false) IS NOT TRUE THEN
    RETURN NULL;
  END IF;
  v_max_run_seconds := nullif(v_control->>'max_run_seconds', '')::integer;
  IF v_max_run_seconds IS NULL OR v_max_run_seconds < 30 OR v_max_run_seconds > 900 THEN
    RAISE EXCEPTION 'control scheduler inválido';
  END IF;

  -- La recuperación vence sólo el lease del scheduler; no rearma efectos
  -- remotos. Los claims remote_attempted siguen en verificación_pendiente.
  SELECT value::jsonb INTO v_worker FROM public.app_internal_config
  WHERE key = 'kommo_devolucion_scheduler_worker' FOR UPDATE;
  IF v_worker IS NOT NULL THEN
    IF coalesce((v_worker->>'acquired_at')::timestamptz, 'infinity'::timestamptz) + make_interval(secs => v_max_run_seconds) > now() THEN
      RETURN NULL;
    END IF;
    v_stale_run := nullif(v_worker->>'run_id', '')::uuid;
    UPDATE public.kommo_devolucion_scheduler_runs
    SET estado = 'error', finished_at = now(),
      detalle = detalle || jsonb_build_object('recovery', 'lease_expired_no_remote_replay')
    WHERE id = v_stale_run AND estado = 'iniciado';
    DELETE FROM public.app_internal_config WHERE key = 'kommo_devolucion_scheduler_worker';
  END IF;

  INSERT INTO public.kommo_devolucion_scheduler_runs(owner, estado)
  VALUES (p_owner, 'iniciado')
  RETURNING id INTO v_run;
  INSERT INTO public.app_internal_config(key, value)
  VALUES ('kommo_devolucion_scheduler_worker', jsonb_build_object('owner', p_owner, 'run_id', v_run, 'acquired_at', now())::text);
  RETURN jsonb_build_object('run_id', v_run);
END;
$$;

CREATE OR REPLACE FUNCTION public.finalizar_kommo_devolucion_scheduler_run(
  p_run uuid, p_owner uuid, p_estado text, p_detalle jsonb DEFAULT '{}'::jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF p_estado NOT IN ('completado', 'error', 'omitido') THEN
    RAISE EXCEPTION 'estado de scheduler inválido';
  END IF;
  UPDATE public.kommo_devolucion_scheduler_runs
  SET estado = p_estado, detalle = p_detalle, finished_at = now()
  WHERE id = p_run AND owner = p_owner AND estado = 'iniciado';
  IF NOT FOUND THEN RETURN false; END IF;
  DELETE FROM public.app_internal_config
  WHERE key = 'kommo_devolucion_scheduler_worker'
    AND (value::jsonb->>'owner') = p_owner::text
    AND (value::jsonb->>'run_id') = p_run::text;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.iniciar_kommo_devolucion_scheduler_run(uuid), public.finalizar_kommo_devolucion_scheduler_run(uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.iniciar_kommo_devolucion_scheduler_run(uuid), public.finalizar_kommo_devolucion_scheduler_run(uuid,uuid,text,jsonb) TO service_role;

INSERT INTO public.app_internal_config(key, value)
VALUES ('kommo_devolucion_scheduler', '{"habilitado":false,"cron":"*/15 * * * *","timeout_milliseconds":55000,"max_run_seconds":600}')
ON CONFLICT (key) DO NOTHING;

-- Runbook de activación (NO ejecutar antes de la autorización de despliegue):
-- 1. Mantener verify_jwt=true. Antes de crear el job, cargar en Vault
--    project_url, kommo_devolucion_cron_api_key (una secret API key, no una
--    publishable key) y kommo_cron_token. El último valor debe coincidir con
--    el control privado app_internal_config.kommo_cron_token que verifica el
--    handler; nunca se revela ni desde diagnósticos ni desde el cliente.
-- 2. Confirmar feature flag/cutoff y dejar este control habilitado.
-- 3. Crear el job con nombre kommo-process-devoluciones, frecuencia tomada del
--    control y POST a /functions/v1/kommo-process-devoluciones. Su cuerpo debe
--    obtener los tres secretos en ejecución (no incrustarlos en cron.job):
--
--    SELECT net.http_post(
--      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url')
--        || '/functions/v1/kommo-process-devoluciones',
--      headers := jsonb_build_object(
--        'Content-Type', 'application/json',
--        'apikey', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'kommo_devolucion_cron_api_key'),
--        'x-cron-token', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'kommo_cron_token')
--      ),
--      body := '{}'::jsonb,
--      timeout_milliseconds := 55000
--    );
--
--    El apikey secreto permite atravesar el gateway con verify_jwt=true; el
--    x-cron-token sigue siendo la segunda autenticación de la automatización.
--    pg_net conserva temporalmente la solicitud en net.http_request_queue:
--    confirmar sus grants antes de activar el job.
-- 4. El endpoint adquiere/finaliza este lease y audita cada ejecución. Tras
--    max_run_seconds recupera el lease sin rearmar PATCH remotos: la outbox
--    conserva remote_attempted para reconciliación por GET.
