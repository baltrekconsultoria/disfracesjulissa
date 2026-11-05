-- ACCIÓN DE DATOS AUTORIZADA ÚNICAMENTE.
-- No ejecutar desde frontend, CI ni migraciones; ejecutar exclusivamente mediante
-- una operación administrativa de datos autorizada.
-- Ejecutar sólo después de instalar y verificar las dos migraciones estructurales
-- de devoluciones. Esta acción no crea ni activa cron jobs.
--
-- El preflight acepta únicamente claves ausentes o los valores exactos y
-- deshabilitados de abajo. Una clave homónima habilitada o con otro valor aborta
-- toda la transacción antes de cualquier inserción.

BEGIN;

DO $$
DECLARE
  v_key text;
  v_value text;
  v_expected jsonb;
BEGIN
  FOR v_key, v_value, v_expected IN
    VALUES
      (
        'kommo_devolucion_automatica',
        NULL::text,
        '{"habilitado":false,"cutoff_recepcion_final":null,"pipeline_id":null,"stage_id":null}'::jsonb
      ),
      (
        'kommo_devolucion_scheduler',
        NULL::text,
        '{"habilitado":false,"cron":"*/15 * * * *","timeout_milliseconds":55000,"max_run_seconds":600}'::jsonb
      )
  LOOP
    SELECT value INTO v_value
    FROM public.app_internal_config
    WHERE key = v_key
    FOR UPDATE;

    IF FOUND AND (v_value::jsonb <> v_expected OR COALESCE((v_value::jsonb ->> 'habilitado')::boolean, false)) THEN
      RAISE EXCEPTION 'Configuración inesperada o habilitada para %, acción cancelada', v_key;
    END IF;
  END LOOP;
END;
$$;

-- Valores originales, conservados sin modificación.
INSERT INTO public.app_internal_config(key, value) VALUES
  ('kommo_devolucion_automatica', '{"habilitado":false,"cutoff_recepcion_final":null,"pipeline_id":null,"stage_id":null}'),
  ('kommo_devolucion_scheduler', '{"habilitado":false,"cron":"*/15 * * * *","timeout_milliseconds":55000,"max_run_seconds":600}')
ON CONFLICT (key) DO NOTHING;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.app_internal_config WHERE key IN ('kommo_devolucion_automatica', 'kommo_devolucion_scheduler')) <> 2 THEN
    RAISE EXCEPTION 'No quedaron las dos configuraciones de devolución';
  END IF;
END;
$$;

COMMIT;

-- Consultas de lectura posteriores: deben devolver exactamente dos filas y ambos
-- valores con habilitado=false. Si no, detener la activación y reconciliar antes.
SELECT key, value::jsonb AS valor_efectivo
FROM public.app_internal_config
WHERE key IN ('kommo_devolucion_automatica', 'kommo_devolucion_scheduler')
ORDER BY key;
