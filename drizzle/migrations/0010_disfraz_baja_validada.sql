ALTER TABLE public.disfraces ADD COLUMN IF NOT EXISTS estado_antes_baja public.disfraz_estado_alquiler;

CREATE OR REPLACE FUNCTION public.motivo_bloqueo_baja(_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT 'Tiene el contrato N° ' || numero_contrato || ' ' || estado::text || '.' FROM alquileres
      WHERE disfraz_id = _id AND estado IN ('reservado','activo','vencido','observado') LIMIT 1),
    (SELECT 'Tiene una orden de lavandería abierta.' FROM ordenes_lavanderia WHERE disfraz_id = _id AND estado <> 'completado' LIMIT 1),
    (SELECT 'Tiene una orden de taller abierta.' FROM ordenes_taller WHERE disfraz_id = _id AND estado <> 'completado' LIMIT 1),
    (SELECT 'Tiene un traslado en curso.' FROM traslados WHERE disfraz_id = _id AND estado NOT IN ('recepcionado','cancelado') LIMIT 1),
    (SELECT 'Está en la transferencia ' || t.codigo || ' en curso.' FROM transferencia_items ti JOIN transferencias t ON t.id = ti.transferencia_id
      WHERE ti.disfraz_id = _id AND ti.recepcionado_at IS NULL AND t.estado NOT IN ('recepcionado','cancelado') LIMIT 1)
  )
$$;
GRANT EXECUTE ON FUNCTION public.motivo_bloqueo_baja(uuid) TO authenticated;

-- Corrección de los ya dados de baja sin contrato ni proceso abierto
UPDATE public.disfraces d
SET estado_antes_baja = d.estado_alquiler, estado_alquiler = 'de_baja'
WHERE d.activo = false AND d.estado_alquiler <> 'de_baja'
  AND public.motivo_bloqueo_baja(d.id) IS NULL;

CREATE OR REPLACE FUNCTION public.fn_disfraz_baja_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_motivo text;
BEGIN
  IF OLD.activo AND NOT NEW.activo THEN
    v_motivo := public.motivo_bloqueo_baja(NEW.id);
    IF v_motivo IS NOT NULL THEN
      RAISE EXCEPTION 'No se puede dar de baja: %', v_motivo;
    END IF;
    NEW.estado_antes_baja := OLD.estado_alquiler;
    NEW.estado_alquiler := 'de_baja';
  ELSIF NOT OLD.activo AND NEW.activo THEN
    IF NEW.estado_alquiler = 'de_baja' THEN
      NEW.estado_alquiler := COALESCE(NULLIF(OLD.estado_antes_baja, 'de_baja'), 'observado');
    END IF;
    NEW.estado_antes_baja := NULL;
  ELSIF NOT OLD.activo AND NOT NEW.activo
        AND NEW.estado_alquiler IS DISTINCT FROM OLD.estado_alquiler
        AND OLD.estado_alquiler = 'de_baja' THEN
    RAISE EXCEPTION 'El disfraz está dado de baja. Reactívalo antes de cambiar su estado.';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_disfraz_baja_guard ON public.disfraces;
CREATE TRIGGER trg_disfraz_baja_guard BEFORE UPDATE OF activo, estado_alquiler ON public.disfraces
FOR EACH ROW EXECUTE FUNCTION public.fn_disfraz_baja_guard();