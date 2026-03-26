-- Backfill: crear alquileres faltantes para TODA la data actual
INSERT INTO alquileres (disfraz_id, cliente_id, estado, notas, user_id)
SELECT d.id, c.id, 'activo', 'Auto-creado por sincronizacion', '7a154cf0-3f80-40f1-b818-c20067a4a10d'::uuid
FROM disfraces d
CROSS JOIN clientes c
WHERE c.nombre = 'CLIENTE MOSTRADOR'
  AND d.estado_alquiler = 'alquilado'
  AND d.activo = true
  AND NOT EXISTS (
    SELECT 1 FROM alquileres a
    WHERE a.disfraz_id = d.id AND a.estado IN ('activo', 'reservado')
  );

-- Funcion trigger
CREATE OR REPLACE FUNCTION sync_disfraz_alquiler()
RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = 'public' AS $$
DECLARE
  v_cliente_id uuid;
BEGIN
  IF NEW.estado_alquiler = 'alquilado'
     AND (OLD.estado_alquiler IS DISTINCT FROM 'alquilado')
     AND NOT EXISTS (
       SELECT 1 FROM alquileres
       WHERE disfraz_id = NEW.id AND estado IN ('activo','reservado')
     )
  THEN
    SELECT id INTO v_cliente_id FROM clientes WHERE nombre = 'CLIENTE MOSTRADOR' LIMIT 1;
    IF v_cliente_id IS NOT NULL THEN
      INSERT INTO alquileres (disfraz_id, cliente_id, estado, notas, user_id)
      VALUES (NEW.id, v_cliente_id, 'activo', 'Auto-creado por trigger', COALESCE(auth.uid(), '7a154cf0-3f80-40f1-b818-c20067a4a10d'::uuid));
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Trigger
DROP TRIGGER IF EXISTS trg_sync_disfraz_alquiler ON disfraces;
CREATE TRIGGER trg_sync_disfraz_alquiler
  AFTER INSERT OR UPDATE OF estado_alquiler ON disfraces
  FOR EACH ROW EXECUTE FUNCTION sync_disfraz_alquiler();