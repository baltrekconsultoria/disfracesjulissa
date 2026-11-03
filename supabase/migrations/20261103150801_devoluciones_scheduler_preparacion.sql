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

-- Singleton no expirable: un corte durante un efecto remoto exige
-- reconciliación explícita; nunca se toma automáticamente un worker anterior.
CREATE OR REPLACE FUNCTION public.iniciar_kommo_devolucion_scheduler_run(p_owner uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_control jsonb;
  v_run uuid;
BEGIN
  SELECT value::jsonb INTO v_control
  FROM public.app_internal_config
  WHERE key = 'kommo_devolucion_scheduler';
  IF COALESCE((v_control->>'habilitado')::boolean, false) IS NOT TRUE THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.app_internal_config(key, value)
  VALUES ('kommo_devolucion_scheduler_worker', jsonb_build_object('owner', p_owner, 'acquired_at', now())::text)
  ON CONFLICT (key) DO NOTHING;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.kommo_devolucion_scheduler_runs(owner, estado)
  VALUES (p_owner, 'iniciado')
  RETURNING id INTO v_run;
  RETURN v_run;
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
    AND (value::jsonb->>'owner') = p_owner::text;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.iniciar_kommo_devolucion_scheduler_run(uuid), public.finalizar_kommo_devolucion_scheduler_run(uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.iniciar_kommo_devolucion_scheduler_run(uuid), public.finalizar_kommo_devolucion_scheduler_run(uuid,uuid,text,jsonb) TO service_role;

INSERT INTO public.app_internal_config(key, value)
VALUES ('kommo_devolucion_scheduler', '{"habilitado":false,"cron":"*/15 * * * *","timeout_milliseconds":55000,"max_run_seconds":600}')
ON CONFLICT (key) DO NOTHING;

-- Runbook de activación (NO ejecutar antes de la autorización de despliegue):
-- 1. Confirmar feature flag/cutoff y dejar este control habilitado.
-- 2. Crear el job con nombre kommo-process-devoluciones, frecuencia tomada del
--    control y POST a /functions/v1/kommo-process-devoluciones.
-- 3. Enviar solo Content-Type y x-cron-token; el token se lee de
--    app_internal_config. Nunca se escribe en cron.job ni en logs.
-- 4. El job debe registrar request_id/estado en esta tabla y no solaparse con
--    una ejecución "iniciado" menor que max_run_seconds.
