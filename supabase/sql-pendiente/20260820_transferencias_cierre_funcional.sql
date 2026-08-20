-- =====================================================================
-- TRANSFERENCIAS — cierre funcional (PENDIENTE DE APLICAR)
-- Disfraces Julissa · 2026-08-20
--
-- ESTADO: INERTE. Este archivo NO está en supabase/migrations/ y NO se
-- ejecuta automáticamente. Aplicar solo con autorización explícita.
--
-- Objetivo: alinear la base de datos con las reglas operativas ya
-- implementadas en el repositorio:
--   R-T01  Preparar NO mueve la ubicación física de la unidad.
--   R-T02  Despachar (en_transito) sí mueve a la ubicación de sistema
--          "EN TRÁNSITO" del almacén origen.
--   R-T07  Permitir cierre EXPLÍCITO con discrepancia (unidades no
--          recibidas), manteniendo trazabilidad; el cierre normal sigue
--          exigiendo el 100% de unidades con ubicación final.
--
-- Reutiliza el trigger existente fn_transferencia_aplicar_estado; no crea
-- tablas ni estados nuevos.
-- =====================================================================

-- 1) Marca explícita de cierre con discrepancia sobre la transferencia.
ALTER TABLE public.transferencias
  ADD COLUMN IF NOT EXISTS cerrada_con_discrepancia boolean NOT NULL DEFAULT false;

-- 2) Redefinición del trigger de estado.
CREATE OR REPLACE FUNCTION public.fn_transferencia_aplicar_estado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_en_transito_id uuid;
  v_pendientes int;
BEGIN
  IF NEW.estado IS NOT DISTINCT FROM OLD.estado THEN
    RETURN NEW;
  END IF;

  -- R-T01: 'preparado' es solo alistamiento logístico: no se toca la
  -- ubicación de las unidades (antes se movían a EN TRÁNSITO aquí).

  -- R-T02: al despachar, las unidades pasan a EN TRÁNSITO del origen.
  IF NEW.estado = 'en_transito' THEN
    SELECT u.id INTO v_en_transito_id
    FROM public.ubicaciones u
    WHERE u.parent_id = NEW.almacen_origen_id
      AND u.es_sistema = true
      AND upper(u.nombre) LIKE 'EN TR%NSITO'
    LIMIT 1;

    IF v_en_transito_id IS NOT NULL THEN
      UPDATE public.disfraces d
         SET ubicacion_id = v_en_transito_id
        FROM public.transferencia_items ti
       WHERE ti.transferencia_id = NEW.id
         AND d.id = ti.disfraz_id;
    END IF;
  END IF;

  -- R-T07: el cierre exige 100% recibido, SALVO cierre explícito con
  -- discrepancia (decisión del responsable, ya registrada en comentarios).
  IF NEW.estado = 'recepcionado' THEN
    SELECT count(*) INTO v_pendientes
      FROM public.transferencia_items ti
     WHERE ti.transferencia_id = NEW.id
       AND ti.ubicacion_destino_final_id IS NULL;

    IF v_pendientes > 0 AND NEW.cerrada_con_discrepancia IS NOT TRUE THEN
      RAISE EXCEPTION 'Faltan % items por recepcionar', v_pendientes;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- NOTA EXPLÍCITA sobre ubicaciones (R-T02 vs R-T03):
--   * 'en_transito' PUEDE asignar la ubicación de SISTEMA "EN TRÁNSITO" del
--     almacén origen (arriba). Es una ubicación logística, no física final.
--   * NUNCA se asigna `transferencia_items.ubicacion_destino_final_id` ni la
--     ubicación definitiva del disfraz antes de la recepción en destino. El
--     destino final lo escribe exclusivamente el proceso de recepción, unidad
--     por unidad. Ningún trigger de este archivo debe adelantarlo.

-- ---------------------------------------------------------------------
-- 3) R-T06 — Integridad DB: una unidad no puede estar en dos transferencias
--    activas a la vez. Cubre condiciones de carrera que la UI y los hooks no
--    pueden garantizar (dos operadores creando lotes en paralelo).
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
-- 4) R-T08 — Cancelar solo ANTES del despacho. No se crean estados nuevos:
--    se restringe la transición hacia el estado existente 'cancelado'.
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
-- 5) Trazabilidad: no se pueden borrar items de una transferencia ya
--    despachada o cerrada. El lote enviado es un hecho histórico.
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
