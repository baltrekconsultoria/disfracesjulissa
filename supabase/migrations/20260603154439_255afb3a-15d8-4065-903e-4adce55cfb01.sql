
-- 1. Reconciliar disfraces desincronizados con alquileres vigentes
UPDATE public.disfraces d
SET estado_alquiler = 'alquilado', updated_at = now()
WHERE EXISTS (
  SELECT 1 FROM public.alquileres a
  WHERE a.disfraz_id = d.id
    AND a.estado = 'activo'
    AND a.contrato_generado_at IS NOT NULL
)
AND d.estado_alquiler IS DISTINCT FROM 'alquilado';

UPDATE public.disfraces d
SET estado_alquiler = 'reservado', updated_at = now()
WHERE EXISTS (
  SELECT 1 FROM public.alquileres a
  WHERE a.disfraz_id = d.id
    AND (a.estado = 'reservado' OR (a.estado = 'activo' AND a.contrato_generado_at IS NULL))
)
AND NOT EXISTS (
  SELECT 1 FROM public.alquileres a2
  WHERE a2.disfraz_id = d.id
    AND a2.estado = 'activo'
    AND a2.contrato_generado_at IS NOT NULL
)
AND d.estado_alquiler NOT IN ('reservado','alquilado');

-- 2. Mejorar trigger de validación: mensaje claro en español si ya existe alquiler vigente
CREATE OR REPLACE FUNCTION public.fn_validate_alquiler_disponible()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_disfraz disfraces%ROWTYPE;
  v_existente text;
BEGIN
  SELECT * INTO v_disfraz FROM public.disfraces WHERE id = NEW.disfraz_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Disfraz no encontrado';
  END IF;
  IF v_disfraz.activo = false THEN
    RAISE EXCEPTION 'El disfraz está dado de baja';
  END IF;

  -- Chequeo explícito: ya existe un alquiler vigente para este disfraz
  SELECT numero_contrato INTO v_existente
  FROM public.alquileres
  WHERE disfraz_id = NEW.disfraz_id
    AND estado IN ('activo','reservado')
  LIMIT 1;

  IF v_existente IS NOT NULL THEN
    RAISE EXCEPTION 'El disfraz ya tiene un contrato vigente (N° %). Debe cerrarse o devolverse antes de generar uno nuevo.', v_existente;
  END IF;

  -- Bypass: alquiler auto-creado por sync_disfraz_alquiler
  IF v_disfraz.estado_alquiler IN ('alquilado','reservado') THEN
    RETURN NEW;
  END IF;

  IF v_disfraz.estado_alquiler NOT IN ('disponible','nuevo') THEN
    RAISE EXCEPTION 'El disfraz no está disponible (estado actual: %)', v_disfraz.estado_alquiler;
  END IF;

  IF NEW.requiere_traslado = true AND NEW.estado <> 'reservado' THEN
    RAISE EXCEPTION 'Un alquiler con traslado debe iniciar en estado reservado';
  END IF;

  RETURN NEW;
END;
$function$;

-- 3. Proteger disfraces: impedir bajar a disponible/nuevo si hay alquiler vigente
CREATE OR REPLACE FUNCTION public.fn_protect_disfraz_estado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_contrato text;
BEGIN
  IF NEW.estado_alquiler IN ('disponible','nuevo')
     AND OLD.estado_alquiler IS DISTINCT FROM NEW.estado_alquiler
  THEN
    SELECT numero_contrato INTO v_contrato
    FROM public.alquileres
    WHERE disfraz_id = NEW.id
      AND estado IN ('activo','reservado')
    LIMIT 1;

    IF v_contrato IS NOT NULL THEN
      RAISE EXCEPTION 'No se puede marcar como % : existe el contrato N° % vigente.', NEW.estado_alquiler, v_contrato;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_protect_disfraz_estado ON public.disfraces;
CREATE TRIGGER trg_protect_disfraz_estado
BEFORE UPDATE ON public.disfraces
FOR EACH ROW EXECUTE FUNCTION public.fn_protect_disfraz_estado();
