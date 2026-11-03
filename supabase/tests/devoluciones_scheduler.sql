\set ON_ERROR_STOP on
-- Se ejecuta contra la base QA desechable después de las migraciones.
-- La transacción completa se revierte para no dejar controles activados.
BEGIN;
INSERT INTO public.app_internal_config(key, value)
VALUES ('kommo_devolucion_scheduler', '{"habilitado":true,"max_run_seconds":30}')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

DO $$
DECLARE
  r1 jsonb;
  r2 jsonb;
  busy jsonb;
BEGIN
  r1 := public.iniciar_kommo_devolucion_scheduler_run('11111111-1111-1111-1111-111111111111');
  IF r1->>'run_id' IS NULL THEN RAISE EXCEPTION 'scheduler did not acquire initial lease'; END IF;
  busy := public.iniciar_kommo_devolucion_scheduler_run('22222222-2222-2222-2222-222222222222');
  IF busy IS NOT NULL THEN RAISE EXCEPTION 'scheduler allowed overlapping lease'; END IF;

  -- Simula interrupción después del lease. La recuperación libera sólo el
  -- scheduler y deja a la outbox responsable de no repetir PATCH remoto.
  UPDATE public.app_internal_config
  SET value = jsonb_set(value::jsonb, '{acquired_at}', to_jsonb(now() - interval '31 seconds'))::text
  WHERE key = 'kommo_devolucion_scheduler_worker';
  r2 := public.iniciar_kommo_devolucion_scheduler_run('22222222-2222-2222-2222-222222222222');
  IF r2->>'run_id' IS NULL THEN RAISE EXCEPTION 'expired lease was not recovered'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.kommo_devolucion_scheduler_runs WHERE id = (r1->>'run_id')::uuid AND estado = 'error' AND detalle->>'recovery' = 'lease_expired_no_remote_replay') THEN
    RAISE EXCEPTION 'expired lease recovery was not audited';
  END IF;
  -- El dueño anterior no puede cerrar ni borrar el lease de la nueva generación.
  IF public.finalizar_kommo_devolucion_scheduler_run((r1->>'run_id')::uuid, '11111111-1111-1111-1111-111111111111', 'error', '{}') IS NOT FALSE THEN
    RAISE EXCEPTION 'stale scheduler owner bypassed fencing';
  END IF;
  IF (SELECT value::jsonb->>'run_id' FROM public.app_internal_config WHERE key = 'kommo_devolucion_scheduler_worker') <> r2->>'run_id' THEN
    RAISE EXCEPTION 'stale scheduler owner removed current lease';
  END IF;
  IF public.finalizar_kommo_devolucion_scheduler_run((r2->>'run_id')::uuid, '22222222-2222-2222-2222-222222222222', 'completado', '{"qa":true}') IS NOT TRUE THEN
    RAISE EXCEPTION 'scheduler lease was not finalized';
  END IF;
END $$;
ROLLBACK;
