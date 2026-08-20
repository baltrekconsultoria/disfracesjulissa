-- =====================================================================
-- TRANSFERENCIAS — cierre funcional CANÓNICO (PENDIENTE DE APLICAR)
-- Disfraces Julissa · 2026-08-20
--
-- ESTADO: INERTE. Este archivo NO está en supabase/migrations/ y NO se
-- ejecuta automáticamente. Aplicar solo con autorización explícita.
--
-- Contexto de producción verificado (2026-08-20):
--   * No hay transferencias activas (8 recepcionadas / 23 items).
--   * `transferencias` aún no tiene `cerrada_con_discrepancia`.
--   * `fn_transferencia_aplicar_estado` mueve la ubicación en
--     `pendiente -> preparado`, lo que contradice R-T01.
--
-- Reglas implementadas:
--   R-T01  Preparar NO mueve la ubicación física de la unidad.
--   R-T02  Despachar mueve a la ubicación de sistema "EN TRÁNSITO" del
--          almacén ORIGEN; llegada a destino mueve a "EN TRÁNSITO" destino.
--   R-T03  El destino final se escribe SOLO en la recepción, unidad a unidad.
--   R-T06  Una unidad no puede estar en dos transferencias activas, ni ser
--          movida/liberada manualmente mientras esté comprometida.
--   R-T07  Cierre normal exige 100% recibido; cierre con discrepancia es
--          explícito, deja evidencia y bloquea las unidades faltantes
--          marcándolas como `observado`.
--   R-T08  Cancelar solo ANTES del despacho.
--
-- No se crean tablas, estados ni enums nuevos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Marca explícita de cierre con discrepancia.
-- ---------------------------------------------------------------------
ALTER TABLE public.transferencias
  ADD COLUMN IF NOT EXISTS cerrada_con_discrepancia boolean NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------
-- Helper: ubicación de sistema "EN TRÁNSITO" de un almacén.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_ubicacion_en_transito(_almacen_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.id
    FROM public.ubicaciones u
   WHERE u.parent_id = _almacen_id
     AND u.es_sistema = true
     AND upper(u.nombre) LIKE 'EN TR%NSITO'
   LIMIT 1;
$$;

-- Helper: ¿la ubicación pertenece al árbol del almacén indicado?
CREATE OR REPLACE FUNCTION public.fn_ubicacion_en_almacen(_ubicacion_id uuid, _almacen_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cur uuid := _ubicacion_id;
  v_parent uuid;
  v_guard int := 0;
BEGIN
  IF _ubicacion_id IS NULL OR _almacen_id IS NULL THEN
    RETURN false;
  END IF;
  WHILE v_cur IS NOT NULL AND v_guard < 20 LOOP
    IF v_cur = _almacen_id THEN
      RETURN true;
    END IF;
    SELECT parent_id INTO v_parent FROM public.ubicaciones WHERE id = v_cur;
    v_cur := v_parent;
    v_guard := v_guard + 1;
  END LOOP;
  RETURN false;
END;
$$;

-- ---------------------------------------------------------------------
-- 2) Trigger maestro de estado de la transferencia.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_transferencia_aplicar_estado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transito_origen uuid;
  v_transito_destino uuid;
  v_item record;
  v_pendientes int;
  v_ubic_actual uuid;
BEGIN
  IF NEW.estado IS NOT DISTINCT FROM OLD.estado THEN
    RETURN NEW;
  END IF;

  v_transito_origen  := public.fn_ubicacion_en_transito(NEW.almacen_origen_id);
  v_transito_destino := public.fn_ubicacion_en_transito(NEW.almacen_destino_id);

  -- R-T01: 'preparado' es solo alistamiento logístico. NO se toca la
  -- ubicación de las unidades ni se registran movimientos físicos.

  -- R-T02: despacho -> EN TRÁNSITO del almacén ORIGEN.
  IF NEW.estado = 'en_transito' AND OLD.estado IN ('pendiente','preparado') THEN
    IF v_transito_origen IS NULL THEN
      RAISE EXCEPTION 'No existe ubicación EN TRÁNSITO para el almacén origen';
    END IF;

    FOR v_item IN
      SELECT ti.disfraz_id, d.ubicacion_id AS ubic_actual
        FROM public.transferencia_items ti
        JOIN public.disfraces d ON d.id = ti.disfraz_id
       WHERE ti.transferencia_id = NEW.id
    LOOP
      UPDATE public.disfraces
         SET ubicacion_id = v_transito_origen, updated_at = now()
       WHERE id = v_item.disfraz_id;

      INSERT INTO public.movimientos
        (disfraz_id, tipo, ubicacion_origen_id, ubicacion_destino_id, motivo, user_id)
      VALUES (v_item.disfraz_id, 'transferencia', v_item.ubic_actual, v_transito_origen,
              'Transferencia ' || NEW.codigo || ' despachada',
              COALESCE(NEW.trasladado_por, auth.uid()));
    END LOOP;
  END IF;

  -- R-T02: llegada al almacén destino -> EN TRÁNSITO destino (solo unidades
  -- que aún no fueron recepcionadas unidad por unidad).
  IF NEW.estado = 'en_destino' AND OLD.estado = 'en_transito' THEN
    IF v_transito_destino IS NULL THEN
      RAISE EXCEPTION 'No existe ubicación EN TRÁNSITO para el almacén destino';
    END IF;

    FOR v_item IN
      SELECT ti.disfraz_id, d.ubicacion_id AS ubic_actual
        FROM public.transferencia_items ti
        JOIN public.disfraces d ON d.id = ti.disfraz_id
       WHERE ti.transferencia_id = NEW.id
         AND ti.ubicacion_destino_final_id IS NULL
    LOOP
      UPDATE public.disfraces
         SET ubicacion_id = v_transito_destino, updated_at = now()
       WHERE id = v_item.disfraz_id;

      INSERT INTO public.movimientos
        (disfraz_id, tipo, ubicacion_origen_id, ubicacion_destino_id, motivo, user_id)
      VALUES (v_item.disfraz_id, 'transferencia', v_item.ubic_actual, v_transito_destino,
              'Transferencia ' || NEW.codigo || ' llegó al almacén destino',
              COALESCE(NEW.recibido_en_destino_por, auth.uid()));
    END LOOP;
  END IF;

  -- R-T07: cierre.
  IF NEW.estado = 'recepcionado' THEN
    SELECT count(*) INTO v_pendientes
      FROM public.transferencia_items ti
     WHERE ti.transferencia_id = NEW.id
       AND ti.ubicacion_destino_final_id IS NULL;

    IF v_pendientes > 0 AND NEW.cerrada_con_discrepancia IS NOT TRUE THEN
      RAISE EXCEPTION 'Faltan % items por recepcionar', v_pendientes;
    END IF;

    -- Las unidades ya recibidas fueron ubicadas por el trigger por item.
    -- Aquí solo se garantiza consistencia de la ubicación final.
    FOR v_item IN
      SELECT ti.disfraz_id, ti.ubicacion_destino_final_id AS destino, d.ubicacion_id AS ubic_actual
        FROM public.transferencia_items ti
        JOIN public.disfraces d ON d.id = ti.disfraz_id
       WHERE ti.transferencia_id = NEW.id
         AND ti.ubicacion_destino_final_id IS NOT NULL
    LOOP
      IF v_item.ubic_actual IS DISTINCT FROM v_item.destino THEN
        UPDATE public.disfraces
           SET ubicacion_id = v_item.destino, updated_at = now()
         WHERE id = v_item.disfraz_id;

        INSERT INTO public.movimientos
          (disfraz_id, tipo, ubicacion_origen_id, ubicacion_destino_id, motivo, user_id)
        VALUES (v_item.disfraz_id, 'transferencia', v_item.ubic_actual, v_item.destino,
                'Transferencia ' || NEW.codigo || ' recepcionada',
                COALESCE(NEW.recepcionado_por, auth.uid()));
      END IF;
    END LOOP;

    -- Faltantes al cierre con discrepancia: conservan su última ubicación
    -- logística, quedan BLOQUEADAS (`observado`, no alquilable por
    -- fn_validate_alquiler_disponible) y dejan evidencia idempotente.
    IF v_pendientes > 0 THEN
      FOR v_item IN
        SELECT ti.id, ti.disfraz_id, ti.observacion
          FROM public.transferencia_items ti
         WHERE ti.transferencia_id = NEW.id
           AND ti.ubicacion_destino_final_id IS NULL
      LOOP
        UPDATE public.disfraces
           SET estado_alquiler = 'observado', updated_at = now()
         WHERE id = v_item.disfraz_id
           AND estado_alquiler IS DISTINCT FROM 'observado';

        IF COALESCE(v_item.observacion, '') NOT ILIKE '%RECEP: UNIDAD NO RECIBIDA AL CIERRE%' THEN
          UPDATE public.transferencia_items
             SET observacion = CASE
                   WHEN COALESCE(trim(v_item.observacion), '') = ''
                     THEN 'RECEP: UNIDAD NO RECIBIDA AL CIERRE'
                   ELSE v_item.observacion || ' | RECEP: UNIDAD NO RECIBIDA AL CIERRE'
                 END
           WHERE id = v_item.id;
        END IF;
      END LOOP;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- El trigger AFTER UPDATE ya existe en producción (trg_transferencia_aplicar_estado);
-- se recrea para garantizar el binding correcto.
DROP TRIGGER IF EXISTS trg_transferencia_aplicar_estado ON public.transferencias;
CREATE TRIGGER trg_transferencia_aplicar_estado
  AFTER UPDATE ON public.transferencias
  FOR EACH ROW EXECUTE FUNCTION public.fn_transferencia_aplicar_estado();

-- NOTA EXPLÍCITA (R-T02 vs R-T03):
--   * 'en_transito' / 'en_destino' usan ubicaciones de SISTEMA "EN TRÁNSITO".
--     Son ubicaciones logísticas, nunca la ubicación física final.
--   * `transferencia_items.ubicacion_destino_final_id` lo escribe EXCLUSIVAMENTE
--     el proceso de recepción, unidad por unidad. Ningún trigger lo adelanta.

-- ---------------------------------------------------------------------
-- 3) R-T03 — Recepción POR UNIDAD.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_transferencia_item_recepcion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_t record;
  v_ubic_actual uuid;
  v_has_children boolean;
  v_activo boolean;
BEGIN
  SELECT t.id, t.codigo, t.estado, t.almacen_destino_id
    INTO v_t
    FROM public.transferencias t
   WHERE t.id = NEW.transferencia_id;

  -- Una transferencia cerrada no admite cambios de recepción.
  IF v_t.estado = 'recepcionado'
     AND NEW.ubicacion_destino_final_id IS DISTINCT FROM OLD.ubicacion_destino_final_id THEN
    RAISE EXCEPTION 'La transferencia % ya está cerrada: no se puede modificar la recepción', v_t.codigo;
  END IF;

  -- Solo interesa la transición null -> ubicación final.
  IF OLD.ubicacion_destino_final_id IS NOT NULL
     OR NEW.ubicacion_destino_final_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_t.estado <> 'en_destino' THEN
    RAISE EXCEPTION 'Solo se puede recepcionar cuando la transferencia está en destino (estado actual: %)', v_t.estado;
  END IF;

  -- La ubicación final debe ser hoja activa dentro del almacén destino.
  SELECT activo INTO v_activo FROM public.ubicaciones WHERE id = NEW.ubicacion_destino_final_id;
  IF v_activo IS NOT TRUE THEN
    RAISE EXCEPTION 'La ubicación final no existe o está inactiva';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.ubicaciones
     WHERE parent_id = NEW.ubicacion_destino_final_id AND activo = true
  ) INTO v_has_children;
  IF v_has_children THEN
    RAISE EXCEPTION 'La ubicación final debe ser de último nivel (sin subniveles activos)';
  END IF;

  IF NOT public.fn_ubicacion_en_almacen(NEW.ubicacion_destino_final_id, v_t.almacen_destino_id) THEN
    RAISE EXCEPTION 'La ubicación final no pertenece al almacén destino de la transferencia';
  END IF;

  SELECT ubicacion_id INTO v_ubic_actual FROM public.disfraces WHERE id = NEW.disfraz_id;

  UPDATE public.disfraces
     SET ubicacion_id = NEW.ubicacion_destino_final_id, updated_at = now()
   WHERE id = NEW.disfraz_id;

  INSERT INTO public.movimientos
    (disfraz_id, tipo, ubicacion_origen_id, ubicacion_destino_id, motivo, user_id)
  VALUES (NEW.disfraz_id, 'transferencia', v_ubic_actual, NEW.ubicacion_destino_final_id,
          'Transferencia ' || v_t.codigo || ' — unidad recepcionada',
          COALESCE(NEW.recepcionado_por, auth.uid()));

  -- R-T04: si llega con falla/pieza faltante reportada en destino, prevalece
  -- `observado`. Nunca se fuerza `disponible` desde este trigger.
  IF COALESCE(NEW.observacion, '') ILIKE '%RECEP:%' THEN
    UPDATE public.disfraces
       SET estado_alquiler = 'observado', updated_at = now()
     WHERE id = NEW.disfraz_id
       AND estado_alquiler IS DISTINCT FROM 'observado';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transferencia_item_recepcion ON public.transferencia_items;
CREATE TRIGGER trg_transferencia_item_recepcion
  -- AFTER: el guard fn_disfraz_guard_transferencia lee
  -- transferencia_items.ubicacion_destino_final_id; en BEFORE aún vería null
  -- y bloquearía el UPDATE legítimo del disfraz a su ubicación final.
  AFTER UPDATE OF ubicacion_destino_final_id, observacion ON public.transferencia_items
  FOR EACH ROW EXECUTE FUNCTION public.fn_transferencia_item_recepcion();

-- ---------------------------------------------------------------------
-- 4) R-T06 — Una unidad no puede estar en dos transferencias activas.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_transferencia_item_unico_activo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_codigo text;
BEGIN
  SELECT t.codigo INTO v_codigo
    FROM public.transferencia_items ti
    JOIN public.transferencias t ON t.id = ti.transferencia_id
   WHERE ti.disfraz_id = NEW.disfraz_id
     AND ti.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
     AND ti.transferencia_id <> NEW.transferencia_id
     AND t.estado IN ('pendiente','preparado','en_transito','en_destino')
   LIMIT 1;

  IF v_codigo IS NOT NULL THEN
    RAISE EXCEPTION 'La unidad ya está comprometida en la transferencia activa %', v_codigo
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transferencia_item_unico_activo ON public.transferencia_items;
CREATE TRIGGER trg_transferencia_item_unico_activo
  BEFORE INSERT OR UPDATE OF disfraz_id, transferencia_id ON public.transferencia_items
  FOR EACH ROW EXECUTE FUNCTION public.fn_transferencia_item_unico_activo();

-- ---------------------------------------------------------------------
-- 5) R-T06 — Bloqueo de cambios manuales sobre unidades comprometidas.
--    Solo se aceptan los cambios legítimos del flujo de transferencias.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_disfraz_guard_transferencia()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_t record;
  v_destino_final uuid;
  v_transito_origen uuid;
  v_transito_destino uuid;
BEGIN
  IF NEW.ubicacion_id IS NOT DISTINCT FROM OLD.ubicacion_id
     AND NEW.estado_alquiler IS NOT DISTINCT FROM OLD.estado_alquiler THEN
    RETURN NEW;
  END IF;

  SELECT t.codigo, t.estado, t.almacen_origen_id, t.almacen_destino_id,
         ti.ubicacion_destino_final_id
    INTO v_t
    FROM public.transferencia_items ti
    JOIN public.transferencias t ON t.id = ti.transferencia_id
   WHERE ti.disfraz_id = NEW.id
     AND t.estado IN ('pendiente','preparado','en_transito','en_destino')
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_destino_final    := v_t.ubicacion_destino_final_id;
  v_transito_origen  := public.fn_ubicacion_en_transito(v_t.almacen_origen_id);
  v_transito_destino := public.fn_ubicacion_en_transito(v_t.almacen_destino_id);

  -- Estado: no se puede liberar la unidad mientras esté comprometida.
  IF NEW.estado_alquiler IS DISTINCT FROM OLD.estado_alquiler
     AND NEW.estado_alquiler IN ('disponible','nuevo') THEN
    RAISE EXCEPTION
      'La unidad está comprometida en la transferencia activa %: no puede marcarse como %',
      v_t.codigo, NEW.estado_alquiler;
  END IF;

  -- Ubicación: solo las ubicaciones válidas según la etapa.
  IF NEW.ubicacion_id IS DISTINCT FROM OLD.ubicacion_id THEN
    IF v_t.estado IN ('pendiente','preparado') THEN
      RAISE EXCEPTION
        'No se puede mover la unidad: está comprometida en la transferencia % (en preparación)',
        v_t.codigo;
    ELSIF v_t.estado = 'en_transito' THEN
      IF NEW.ubicacion_id IS DISTINCT FROM v_transito_origen THEN
        RAISE EXCEPTION
          'La unidad está EN TRÁNSITO en la transferencia %: solo se admite la ubicación de tránsito de origen',
          v_t.codigo;
      END IF;
    ELSIF v_t.estado = 'en_destino' THEN
      IF NEW.ubicacion_id IS DISTINCT FROM v_transito_destino
         AND (v_destino_final IS NULL OR NEW.ubicacion_id IS DISTINCT FROM v_destino_final) THEN
        RAISE EXCEPTION
          'La unidad pertenece a la transferencia % en destino: solo se admite tránsito destino o su ubicación final recepcionada',
          v_t.codigo;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_disfraz_guard_transferencia ON public.disfraces;
CREATE TRIGGER trg_disfraz_guard_transferencia
  BEFORE UPDATE OF ubicacion_id, estado_alquiler ON public.disfraces
  FOR EACH ROW EXECUTE FUNCTION public.fn_disfraz_guard_transferencia();

-- ---------------------------------------------------------------------
-- 6) R-T08 — Cancelar solo ANTES del despacho.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_transferencia_guard_cancelacion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.estado = 'cancelado'
     AND OLD.estado IS DISTINCT FROM 'cancelado'
     AND OLD.estado IN ('en_transito','en_destino','recepcionado') THEN
    RAISE EXCEPTION
      'No se puede cancelar una transferencia ya despachada (estado %). Ciérrala por recepción o discrepancia.',
      OLD.estado;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transferencia_guard_cancelacion ON public.transferencias;
CREATE TRIGGER trg_transferencia_guard_cancelacion
  BEFORE UPDATE OF estado ON public.transferencias
  FOR EACH ROW EXECUTE FUNCTION public.fn_transferencia_guard_cancelacion();

-- ---------------------------------------------------------------------
-- 7) Trazabilidad: no se borran items de una transferencia despachada.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_transferencia_item_no_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_estado text;
BEGIN
  SELECT t.estado::text INTO v_estado
    FROM public.transferencias t
   WHERE t.id = OLD.transferencia_id;

  IF v_estado IN ('en_transito','en_destino','recepcionado') THEN
    RAISE EXCEPTION 'No se pueden eliminar unidades de una transferencia en estado %', v_estado;
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_transferencia_item_no_delete ON public.transferencia_items;
CREATE TRIGGER trg_transferencia_item_no_delete
  BEFORE DELETE ON public.transferencia_items
  FOR EACH ROW EXECUTE FUNCTION public.fn_transferencia_item_no_delete();
