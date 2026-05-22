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
  IF v_disfraz.estado_alquiler NOT IN ('disponible','nuevo') THEN
    RAISE EXCEPTION 'El disfraz no está disponible (estado actual: %)', v_disfraz.estado_alquiler;
  END IF;

  IF NEW.requiere_traslado = true AND NEW.estado <> 'reservado' THEN
    RAISE EXCEPTION 'Un alquiler con traslado debe iniciar en estado reservado';
  END IF;

  RETURN NEW;
END;
$function$;