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
