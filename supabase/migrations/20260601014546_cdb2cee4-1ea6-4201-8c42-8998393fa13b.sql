
-- 1. Nuevos estados en el enum
ALTER TYPE traslado_estado ADD VALUE IF NOT EXISTS 'preparado' BEFORE 'en_transito';
ALTER TYPE traslado_estado ADD VALUE IF NOT EXISTS 'en_destino' BEFORE 'recepcionado';

-- 2. Nuevos campos en traslados
ALTER TABLE public.traslados
  ADD COLUMN IF NOT EXISTS preparado_por uuid,
  ADD COLUMN IF NOT EXISTS fecha_preparado timestamptz,
  ADD COLUMN IF NOT EXISTS recibido_en_destino_por uuid,
  ADD COLUMN IF NOT EXISTS fecha_recibido_destino timestamptz;

-- 3. Flag de sistema en ubicaciones
ALTER TABLE public.ubicaciones
  ADD COLUMN IF NOT EXISTS es_sistema boolean NOT NULL DEFAULT false;

-- 4. Crear ubicación "EN TRÁNSITO" bajo cada almacén existente
INSERT INTO public.ubicaciones (parent_id, tipo, nombre, es_sistema, activo)
SELECT a.id, 'sector'::ubicacion_tipo, 'EN TRÁNSITO', true, true
FROM public.ubicaciones a
WHERE a.tipo = 'almacen' AND a.activo = true
  AND NOT EXISTS (
    SELECT 1 FROM public.ubicaciones c
    WHERE c.parent_id = a.id AND c.nombre = 'EN TRÁNSITO' AND c.es_sistema = true
  );

-- 5. Trigger para auto-crear "EN TRÁNSITO" al crear un nuevo almacén
CREATE OR REPLACE FUNCTION public.fn_auto_create_en_transito()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.tipo = 'almacen' AND NEW.parent_id IS NULL THEN
    INSERT INTO public.ubicaciones (parent_id, tipo, nombre, es_sistema, activo)
    VALUES (NEW.id, 'sector'::ubicacion_tipo, 'EN TRÁNSITO', true, true)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_create_en_transito ON public.ubicaciones;
CREATE TRIGGER trg_auto_create_en_transito
AFTER INSERT ON public.ubicaciones
FOR EACH ROW EXECUTE FUNCTION public.fn_auto_create_en_transito();

-- 6. Tabla de comentarios por rol
DO $$ BEGIN
  CREATE TYPE traslado_comentario_rol AS ENUM (
    'solicitante','preparador','transportista','receptor_destino','recepcionista_final'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS public.traslado_comentarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  traslado_id uuid NOT NULL REFERENCES public.traslados(id) ON DELETE CASCADE,
  rol traslado_comentario_rol NOT NULL,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  comentario text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_traslado_comentarios_traslado ON public.traslado_comentarios(traslado_id, created_at);

GRANT SELECT, INSERT ON public.traslado_comentarios TO authenticated;
GRANT ALL ON public.traslado_comentarios TO service_role;

ALTER TABLE public.traslado_comentarios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS traslado_comentarios_select ON public.traslado_comentarios;
CREATE POLICY traslado_comentarios_select
ON public.traslado_comentarios
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS traslado_comentarios_insert ON public.traslado_comentarios;
CREATE POLICY traslado_comentarios_insert
ON public.traslado_comentarios
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = auth.uid() AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_permission(auth.uid(), 'traslados'::text, 'write'::text)
    OR has_permission(auth.uid(), 'alquileres'::text, 'write'::text)
  )
);

-- 7. Trigger ampliado para los nuevos estados intermedios
CREATE OR REPLACE FUNCTION public.fn_traslado_aplicar_recepcion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transito_origen uuid;
  v_transito_destino uuid;
BEGIN
  -- Resolver ubicaciones EN TRÁNSITO
  SELECT id INTO v_transito_origen
  FROM public.ubicaciones
  WHERE parent_id = NEW.almacen_origen_id AND nombre = 'EN TRÁNSITO' AND es_sistema = true
  LIMIT 1;

  SELECT id INTO v_transito_destino
  FROM public.ubicaciones
  WHERE parent_id = NEW.almacen_destino_id AND nombre = 'EN TRÁNSITO' AND es_sistema = true
  LIMIT 1;

  -- pendiente -> preparado : disfraz queda EN TRÁNSITO en origen
  IF OLD.estado = 'pendiente' AND NEW.estado = 'preparado' THEN
    IF v_transito_origen IS NOT NULL THEN
      UPDATE public.disfraces
      SET ubicacion_id = v_transito_origen, updated_at = now()
      WHERE id = NEW.disfraz_id;

      INSERT INTO public.movimientos (disfraz_id, tipo, ubicacion_destino_id, motivo, user_id)
      VALUES (NEW.disfraz_id, 'transferencia', v_transito_origen,
              'Traslado preparado/empacado en origen',
              COALESCE(NEW.preparado_por, auth.uid()));
    END IF;
  END IF;

  -- (pendiente|preparado) -> en_transito : salida física
  IF OLD.estado IN ('pendiente','preparado') AND NEW.estado = 'en_transito' THEN
    INSERT INTO public.movimientos (disfraz_id, tipo, ubicacion_origen_id, motivo, user_id)
    VALUES (
      NEW.disfraz_id,
      'transferencia',
      (SELECT ubicacion_id FROM public.disfraces WHERE id = NEW.disfraz_id),
      'Traslado interno iniciado',
      COALESCE(NEW.trasladado_por, auth.uid())
    );
  END IF;

  -- en_transito -> en_destino : llegó al almacén destino, aún sin ubicar
  IF OLD.estado = 'en_transito' AND NEW.estado = 'en_destino' THEN
    IF v_transito_destino IS NOT NULL THEN
      UPDATE public.disfraces
      SET ubicacion_id = v_transito_destino, updated_at = now()
      WHERE id = NEW.disfraz_id;

      INSERT INTO public.movimientos (disfraz_id, tipo, ubicacion_destino_id, motivo, user_id)
      VALUES (NEW.disfraz_id, 'transferencia', v_transito_destino,
              'Traslado llegó al almacén destino',
              COALESCE(NEW.recibido_en_destino_por, auth.uid()));
    END IF;
  END IF;

  -- (cualquiera) -> recepcionado : asignar ubicación final + activar alquiler
  IF OLD.estado IN ('pendiente','preparado','en_transito','en_destino') AND NEW.estado = 'recepcionado' THEN
    IF NEW.ubicacion_destino_final_id IS NULL THEN
      RAISE EXCEPTION 'Debe indicar la ubicación final exacta al recepcionar el traslado';
    END IF;

    UPDATE public.disfraces
    SET ubicacion_id = NEW.ubicacion_destino_final_id, updated_at = now()
    WHERE id = NEW.disfraz_id;

    INSERT INTO public.movimientos (disfraz_id, tipo, ubicacion_destino_id, motivo, user_id)
    VALUES (
      NEW.disfraz_id,
      'transferencia',
      NEW.ubicacion_destino_final_id,
      'Traslado interno recepcionado',
      COALESCE(NEW.recepcionado_por, auth.uid())
    );

    IF NEW.alquiler_id IS NOT NULL THEN
      UPDATE public.alquileres
      SET estado = 'activo', updated_at = now()
      WHERE id = NEW.alquiler_id AND estado = 'reservado';
    END IF;
  END IF;

  -- cancelado: liberar alquiler vinculado
  IF OLD.estado IN ('pendiente','preparado','en_transito','en_destino') AND NEW.estado = 'cancelado' THEN
    IF NEW.alquiler_id IS NOT NULL THEN
      UPDATE public.alquileres
      SET estado = 'devuelto', fecha_devolucion_real = now(), updated_at = now()
      WHERE id = NEW.alquiler_id AND estado IN ('reservado','activo');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
