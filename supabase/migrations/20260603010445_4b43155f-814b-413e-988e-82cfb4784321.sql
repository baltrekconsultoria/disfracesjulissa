
CREATE OR REPLACE FUNCTION public.sync_alquiler_to_disfraz()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_estado_disfraz disfraz_estado_alquiler;
  v_nuevo_estado disfraz_estado_alquiler;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.estado IN ('activo','reservado') THEN
    SELECT estado_alquiler INTO v_estado_disfraz FROM disfraces WHERE id = NEW.disfraz_id;
    IF NEW.contrato_generado_at IS NOT NULL THEN
      IF v_estado_disfraz IS DISTINCT FROM 'alquilado' THEN
        UPDATE disfraces SET estado_alquiler = 'alquilado', updated_at = now()
        WHERE id = NEW.disfraz_id;
      END IF;
    ELSE
      IF v_estado_disfraz NOT IN ('reservado','alquilado') THEN
        UPDATE disfraces SET estado_alquiler = 'reservado', updated_at = now()
        WHERE id = NEW.disfraz_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.contrato_generado_at IS NULL
     AND NEW.contrato_generado_at IS NOT NULL
     AND NEW.estado IN ('activo','reservado')
  THEN
    UPDATE disfraces SET estado_alquiler = 'alquilado', updated_at = now()
    WHERE id = NEW.disfraz_id
      AND estado_alquiler IS DISTINCT FROM 'alquilado';
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.estado IN ('activo','reservado')
     AND NEW.estado IN ('devuelto','perdido','vencido','observado')
  THEN
    IF NOT EXISTS (
      SELECT 1 FROM alquileres
      WHERE disfraz_id = NEW.disfraz_id
        AND id <> NEW.id
        AND estado IN ('activo','reservado')
    ) THEN
      v_nuevo_estado := CASE NEW.estado
        WHEN 'observado' THEN 'observado'::disfraz_estado_alquiler
        WHEN 'perdido'   THEN 'perdido'::disfraz_estado_alquiler
        WHEN 'vencido'   THEN 'vencido'::disfraz_estado_alquiler
        WHEN 'devuelto'  THEN 'devuelto'::disfraz_estado_alquiler
      END;
      SELECT estado_alquiler INTO v_estado_disfraz FROM disfraces WHERE id = NEW.disfraz_id;
      IF v_estado_disfraz IN ('alquilado','reservado') THEN
        UPDATE disfraces
        SET estado_alquiler = v_nuevo_estado, updated_at = now()
        WHERE id = NEW.disfraz_id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_alquiler_to_disfraz ON public.alquileres;
CREATE TRIGGER trg_sync_alquiler_to_disfraz
AFTER INSERT OR UPDATE ON public.alquileres
FOR EACH ROW EXECUTE FUNCTION public.sync_alquiler_to_disfraz();

-- Corrección histórica: disfraces colgados en alquilado/reservado sin alquiler vigente
WITH ultimos AS (
  SELECT DISTINCT ON (a.disfraz_id)
    a.disfraz_id, a.estado AS alq_estado
  FROM public.alquileres a
  ORDER BY a.disfraz_id, a.created_at DESC
)
UPDATE public.disfraces d
SET estado_alquiler = CASE COALESCE(u.alq_estado::text, 'sin_historial')
    WHEN 'observado' THEN 'observado'::disfraz_estado_alquiler
    WHEN 'perdido'   THEN 'perdido'::disfraz_estado_alquiler
    WHEN 'vencido'   THEN 'vencido'::disfraz_estado_alquiler
    WHEN 'devuelto'  THEN 'devuelto'::disfraz_estado_alquiler
    ELSE 'disponible'::disfraz_estado_alquiler
  END,
  updated_at = now()
FROM (SELECT id FROM public.disfraces WHERE estado_alquiler IN ('alquilado','reservado')) cand
LEFT JOIN ultimos u ON u.disfraz_id = cand.id
WHERE d.id = cand.id
  AND NOT EXISTS (
    SELECT 1 FROM public.alquileres a2
    WHERE a2.disfraz_id = d.id AND a2.estado IN ('activo','reservado')
  );
