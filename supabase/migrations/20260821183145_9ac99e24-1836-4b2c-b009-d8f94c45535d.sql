ALTER TABLE public.alquileres
  ADD COLUMN IF NOT EXISTS motivo_anulacion text,
  ADD COLUMN IF NOT EXISTS anulado_at timestamptz,
  ADD COLUMN IF NOT EXISTS anulado_por uuid;

-- Inventario: 'anulado' libera el disfraz como 'disponible' (no como devolución)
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
     AND NEW.estado IN ('devuelto','perdido','vencido','observado','anulado')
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
        WHEN 'anulado'   THEN 'disponible'::disfraz_estado_alquiler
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

-- Trigger inverso: nunca reescribir un alquiler anulado como devuelto
CREATE OR REPLACE FUNCTION public.sync_disfraz_alquiler()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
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

-- Cancelación atómica por número de contrato
CREATE OR REPLACE FUNCTION public.cancelar_alquiler_contrato(_numero_contrato text, _motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_motivo text := upper(btrim(coalesce(_motivo, '')));
  v_total int;
  v_bloqueo text;
  v_traslados uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
  END IF;

  IF NOT (public.has_role(v_uid, 'admin'::app_role)
          OR public.has_permission(v_uid, 'alquileres', 'write')) THEN
    RAISE EXCEPTION 'No autorizado para cancelar alquileres';
  END IF;

  IF length(v_motivo) < 5 THEN
    RAISE EXCEPTION 'Debes indicar el motivo de la cancelación (mínimo 5 caracteres)';
  END IF;

  PERFORM 1 FROM public.alquileres
   WHERE numero_contrato = _numero_contrato
   FOR UPDATE;

  SELECT count(*) INTO v_total
    FROM public.alquileres WHERE numero_contrato = _numero_contrato;

  IF v_total = 0 THEN
    RAISE EXCEPTION 'Contrato N° % no encontrado', _numero_contrato;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.alquileres
     WHERE numero_contrato = _numero_contrato AND firma_recibi IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'El contrato N° % ya tiene firma RECIBÍ: corresponde registrar la devolución, no la cancelación', _numero_contrato;
  END IF;

  SELECT string_agg(DISTINCT estado::text, ', ') INTO v_bloqueo
    FROM public.alquileres
   WHERE numero_contrato = _numero_contrato
     AND estado NOT IN ('activo','reservado');

  IF v_bloqueo IS NOT NULL THEN
    RAISE EXCEPTION 'El contrato N° % ya no está vigente (estado: %). No se puede cancelar', _numero_contrato, v_bloqueo;
  END IF;

  SELECT string_agg(DISTINCT t.estado::text, ', ') INTO v_bloqueo
    FROM public.alquileres a
    JOIN public.traslados t ON t.id = a.traslado_id
   WHERE a.numero_contrato = _numero_contrato
     AND t.estado IN ('en_transito','en_destino','recepcionado');

  IF v_bloqueo IS NOT NULL THEN
    RAISE EXCEPTION 'El traslado interno del contrato N° % ya tuvo movimiento físico (estado: %). Primero debe resolverse el retorno del disfraz', _numero_contrato, v_bloqueo;
  END IF;

  SELECT array_agg(t.id) INTO v_traslados
    FROM public.alquileres a
    JOIN public.traslados t ON t.id = a.traslado_id
   WHERE a.numero_contrato = _numero_contrato
     AND t.estado IN ('pendiente','preparado');

  -- 1) Anular el contrato completo (dispara la liberación del disfraz)
  UPDATE public.alquileres
     SET estado = 'anulado',
         motivo_anulacion = v_motivo,
         anulado_at = now(),
         anulado_por = v_uid,
         updated_at = now()
   WHERE numero_contrato = _numero_contrato;

  -- 2) Recién después, cancelar los traslados sin movimiento físico
  IF v_traslados IS NOT NULL THEN
    UPDATE public.traslados
       SET estado = 'cancelado', updated_at = now()
     WHERE id = ANY(v_traslados)
       AND estado IN ('pendiente','preparado');
  END IF;

  RETURN jsonb_build_object(
    'numero_contrato', _numero_contrato,
    'canceladas', v_total,
    'traslados_cancelados', coalesce(array_length(v_traslados, 1), 0)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.cancelar_alquiler_contrato(text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.cancelar_alquiler_contrato(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_alquiler_contrato(text, text) TO service_role;