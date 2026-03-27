
-- 1. Unique partial index to prevent duplicate active rentals
CREATE UNIQUE INDEX IF NOT EXISTS ux_alquiler_activo_disfraz 
  ON public.alquileres(disfraz_id) WHERE estado IN ('activo','reservado');

-- 2. Improved sync function: handles both directions
CREATE OR REPLACE FUNCTION public.sync_disfraz_alquiler()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_cliente_id uuid;
BEGIN
  -- When changing TO alquilado: create alquiler if none exists
  IF NEW.estado_alquiler = 'alquilado'
     AND (OLD IS NULL OR OLD.estado_alquiler IS DISTINCT FROM 'alquilado')
     AND NOT EXISTS (
       SELECT 1 FROM alquileres
       WHERE disfraz_id = NEW.id AND estado IN ('activo','reservado')
     )
  THEN
    SELECT id INTO v_cliente_id FROM clientes WHERE nombre = 'CLIENTE MOSTRADOR' LIMIT 1;
    IF v_cliente_id IS NULL THEN
      INSERT INTO clientes (nombre, notas) VALUES ('CLIENTE MOSTRADOR', 'Cliente generico para alquileres sin cliente especifico')
      RETURNING id INTO v_cliente_id;
    END IF;
    INSERT INTO alquileres (disfraz_id, cliente_id, estado, notas, user_id)
    VALUES (NEW.id, v_cliente_id, 'activo', 'Auto-creado por trigger', COALESCE(auth.uid(), '7a154cf0-3f80-40f1-b818-c20067a4a10d'::uuid))
    ON CONFLICT DO NOTHING;
  END IF;

  -- When changing FROM alquilado to another state: close active rental
  IF OLD IS NOT NULL 
     AND OLD.estado_alquiler = 'alquilado' 
     AND NEW.estado_alquiler IS DISTINCT FROM 'alquilado'
  THEN
    UPDATE alquileres 
    SET estado = 'devuelto', 
        fecha_devolucion_real = now(),
        updated_at = now()
    WHERE disfraz_id = NEW.id 
      AND estado IN ('activo','reservado');
  END IF;

  RETURN NEW;
END $function$;

-- 3. Recreate trigger
DROP TRIGGER IF EXISTS trg_sync_disfraz_alquiler ON public.disfraces;
CREATE TRIGGER trg_sync_disfraz_alquiler
  AFTER INSERT OR UPDATE OF estado_alquiler ON public.disfraces
  FOR EACH ROW EXECUTE FUNCTION public.sync_disfraz_alquiler();

-- 4. Backfill: create missing alquileres for currently alquilado disfraces
INSERT INTO alquileres (disfraz_id, cliente_id, estado, notas, user_id)
SELECT d.id, c.id, 'activo', 'Backfill sync', 
  COALESCE(d.created_by, '7a154cf0-3f80-40f1-b818-c20067a4a10d'::uuid)
FROM disfraces d
JOIN clientes c ON c.nombre = 'CLIENTE MOSTRADOR'
WHERE d.estado_alquiler = 'alquilado' AND d.activo = true
AND NOT EXISTS (
  SELECT 1 FROM alquileres a 
  WHERE a.disfraz_id = d.id AND a.estado IN ('activo','reservado')
)
ON CONFLICT DO NOTHING;
