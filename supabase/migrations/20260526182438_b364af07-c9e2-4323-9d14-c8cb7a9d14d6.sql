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

  -- Bypass: alquiler auto-creado por sync_disfraz_alquiler.
  -- Si el disfraz ya quedó en 'alquilado' por un cambio manual y no existe
  -- todavía otro alquiler activo/reservado, este INSERT es el que el trigger
  -- de sincronización está creando para reflejar dicho cambio.
  IF v_disfraz.estado_alquiler = 'alquilado'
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