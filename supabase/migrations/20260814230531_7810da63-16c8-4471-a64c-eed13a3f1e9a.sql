ALTER TYPE public.alquiler_estado ADD VALUE IF NOT EXISTS 'anulado';

CREATE OR REPLACE FUNCTION public.sync_disfraz_alquiler()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- NOTA: la creación automática de contratos "CLIENTE MOSTRADOR" fue eliminada.
  -- Un alquiler solo puede crearse desde el módulo de Alquileres, con cliente real.

  -- Al salir de 'alquilado': cerrar el contrato vigente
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