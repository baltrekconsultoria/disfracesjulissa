-- 1) Función bidireccional: cambios en alquileres → sincroniza disfraces
CREATE OR REPLACE FUNCTION public.sync_alquiler_to_disfraz()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_estado_disfraz disfraz_estado_alquiler;
BEGIN
  -- INSERT de alquiler activo/reservado → disfraz debe estar alquilado
  IF TG_OP = 'INSERT' AND NEW.estado IN ('activo','reservado') THEN
    SELECT estado_alquiler INTO v_estado_disfraz FROM disfraces WHERE id = NEW.disfraz_id;
    IF v_estado_disfraz IS DISTINCT FROM 'alquilado' THEN
      UPDATE disfraces SET estado_alquiler = 'alquilado', updated_at = now()
      WHERE id = NEW.disfraz_id;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: alquiler pasa de activo/reservado a estado de cierre
  IF TG_OP = 'UPDATE'
     AND OLD.estado IN ('activo','reservado')
     AND NEW.estado IN ('devuelto','perdido','vencido')
  THEN
    -- Solo regresar a 'disponible' si no hay otro alquiler activo/reservado para ese disfraz
    IF NOT EXISTS (
      SELECT 1 FROM alquileres
      WHERE disfraz_id = NEW.disfraz_id
        AND id <> NEW.id
        AND estado IN ('activo','reservado')
    ) THEN
      SELECT estado_alquiler INTO v_estado_disfraz FROM disfraces WHERE id = NEW.disfraz_id;
      IF v_estado_disfraz = 'alquilado' THEN
        UPDATE disfraces SET estado_alquiler = 'disponible', updated_at = now()
        WHERE id = NEW.disfraz_id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 2) Trigger en alquileres
DROP TRIGGER IF EXISTS trg_sync_alquiler_to_disfraz ON public.alquileres;
CREATE TRIGGER trg_sync_alquiler_to_disfraz
AFTER INSERT OR UPDATE ON public.alquileres
FOR EACH ROW
EXECUTE FUNCTION public.sync_alquiler_to_disfraz();

-- 3) Corrección puntual DJ-000417 (Opción A: recrear alquiler activo)
DO $$
DECLARE
  v_disfraz_id uuid;
  v_cliente_id uuid;
BEGIN
  SELECT id INTO v_disfraz_id FROM disfraces WHERE sku = 'DJ-000417';
  IF v_disfraz_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM alquileres WHERE disfraz_id = v_disfraz_id AND estado IN ('activo','reservado'))
  THEN
    SELECT id INTO v_cliente_id FROM clientes WHERE nombre = 'CLIENTE MOSTRADOR' LIMIT 1;
    IF v_cliente_id IS NULL THEN
      INSERT INTO clientes (nombre, notas)
      VALUES ('CLIENTE MOSTRADOR', 'Cliente generico para alquileres sin cliente especifico')
      RETURNING id INTO v_cliente_id;
    END IF;
    INSERT INTO alquileres (disfraz_id, cliente_id, estado, notas, user_id)
    VALUES (v_disfraz_id, v_cliente_id, 'activo',
            'Auto-recreado: corrección de desincronización (disfraz alquilado sin alquiler activo)',
            '7a154cf0-3f80-40f1-b818-c20067a4a10d'::uuid);
  END IF;
END $$;

-- 4) Barrido: para el RESTO de disfraces 'alquilado' sin alquiler activo,
--    si el último alquiler fue cerrado, regresarlos a 'disponible'.
UPDATE disfraces d
SET estado_alquiler = 'disponible', updated_at = now()
WHERE d.estado_alquiler = 'alquilado'
  AND d.sku <> 'DJ-000417'
  AND NOT EXISTS (
    SELECT 1 FROM alquileres a
    WHERE a.disfraz_id = d.id AND a.estado IN ('activo','reservado')
  )
  AND EXISTS (
    SELECT 1 FROM alquileres a
    WHERE a.disfraz_id = d.id AND a.estado IN ('devuelto','perdido','vencido')
  );