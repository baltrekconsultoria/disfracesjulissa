
-- Update trigger so disfraz becomes 'alquilado' only when the contract is printed
-- for the first time. Until then, an alquiler (with or without traslado) leaves
-- the disfraz in 'reservado'.

CREATE OR REPLACE FUNCTION public.sync_alquiler_to_disfraz()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_estado_disfraz disfraz_estado_alquiler;
BEGIN
  -- INSERT
  IF TG_OP = 'INSERT' AND NEW.estado IN ('activo','reservado') THEN
    SELECT estado_alquiler INTO v_estado_disfraz FROM disfraces WHERE id = NEW.disfraz_id;

    IF NEW.contrato_generado_at IS NOT NULL THEN
      -- Contrato ya sellado al crear (no debería pasar con el nuevo flujo, pero por seguridad)
      IF v_estado_disfraz IS DISTINCT FROM 'alquilado' THEN
        UPDATE disfraces SET estado_alquiler = 'alquilado', updated_at = now()
        WHERE id = NEW.disfraz_id;
      END IF;
    ELSE
      -- Reserva / alquiler sin contrato impreso aún → reservado
      IF v_estado_disfraz NOT IN ('reservado','alquilado') THEN
        UPDATE disfraces SET estado_alquiler = 'reservado', updated_at = now()
        WHERE id = NEW.disfraz_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: sello de contrato por primera vez → alquilado
  IF TG_OP = 'UPDATE'
     AND OLD.contrato_generado_at IS NULL
     AND NEW.contrato_generado_at IS NOT NULL
     AND NEW.estado IN ('activo','reservado')
  THEN
    UPDATE disfraces SET estado_alquiler = 'alquilado', updated_at = now()
    WHERE id = NEW.disfraz_id
      AND estado_alquiler IS DISTINCT FROM 'alquilado';
  END IF;

  -- UPDATE: alquiler pasa a estado de cierre → liberar disfraz si no quedan otros vigentes
  IF TG_OP = 'UPDATE'
     AND OLD.estado IN ('activo','reservado')
     AND NEW.estado IN ('devuelto','perdido','vencido')
  THEN
    IF NOT EXISTS (
      SELECT 1 FROM alquileres
      WHERE disfraz_id = NEW.disfraz_id
        AND id <> NEW.id
        AND estado IN ('activo','reservado')
    ) THEN
      SELECT estado_alquiler INTO v_estado_disfraz FROM disfraces WHERE id = NEW.disfraz_id;
      IF v_estado_disfraz IN ('alquilado','reservado') THEN
        UPDATE disfraces SET estado_alquiler = 'disponible', updated_at = now()
        WHERE id = NEW.disfraz_id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Permitir crear alquiler cuando el disfraz ya está en 'reservado' por auto-sync previo
CREATE OR REPLACE FUNCTION public.fn_validate_alquiler_disponible()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_disfraz disfraces%ROWTYPE;
BEGIN
  SELECT * INTO v_disfraz FROM public.disfraces WHERE id = NEW.disfraz_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Disfraz no encontrado';
  END IF;
  IF v_disfraz.activo = false THEN
    RAISE EXCEPTION 'El disfraz está dado de baja';
  END IF;

  -- Bypass: alquiler auto-creado por sync_disfraz_alquiler (estado ya en alquilado/reservado
  -- pero sin alquiler vigente).
  IF v_disfraz.estado_alquiler IN ('alquilado','reservado')
     AND NOT EXISTS (
       SELECT 1 FROM public.alquileres
       WHERE disfraz_id = NEW.disfraz_id
         AND estado IN ('activo','reservado')
     )
  THEN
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
