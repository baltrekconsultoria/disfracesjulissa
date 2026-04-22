DO $$
DECLARE
  v_user_id uuid;
BEGIN
  SELECT id INTO v_user_id FROM public.profiles WHERE dni = '72696484';

  IF v_user_id IS NULL THEN
    RAISE NOTICE 'Usuario con DNI 72696484 no encontrado, nada que limpiar';
    RETURN;
  END IF;

  DELETE FROM public.audit_log WHERE user_id = v_user_id;
  DELETE FROM public.movimientos WHERE user_id = v_user_id;
  DELETE FROM public.ordenes_taller WHERE user_id = v_user_id;
  DELETE FROM public.ordenes_lavanderia WHERE user_id = v_user_id;
  DELETE FROM public.alquileres WHERE user_id = v_user_id;

  -- Soft delete disfraces creados por el usuario
  UPDATE public.disfraces
  SET activo = false,
      deactivated_at = now(),
      deactivated_reason = 'LIMPIEZA DATOS PRUEBA'
  WHERE created_by = v_user_id AND activo = true;
END $$;

-- Soft delete de disfraces de prueba (cualquier autor)
UPDATE public.disfraces
SET activo = false,
    deactivated_at = now(),
    deactivated_reason = 'LIMPIEZA DATOS PRUEBA'
WHERE (nombre ILIKE '%PRUEBA%' OR nombre ILIKE '%PRUEBAS%')
  AND activo = true;