
-- ============================================================
-- 1. PARAMETROS SISTEMA EN TAXONOMIAS
-- ============================================================
INSERT INTO public.taxonomias (tipo, valor, parent_valor, activo, orden)
VALUES ('parametro_sistema', '2', 'traslado_buffer_dias', true, 0)
ON CONFLICT DO NOTHING;

-- ============================================================
-- 2. PROFILES: almacen operativo
-- ============================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS almacen_operativo_id uuid REFERENCES public.ubicaciones(id);

-- ============================================================
-- 3. ALQUILERES: nuevos campos + secuencia de contrato
-- ============================================================
CREATE SEQUENCE IF NOT EXISTS public.contrato_seq START 1;

ALTER TABLE public.alquileres
  ADD COLUMN IF NOT EXISTS numero_contrato text,
  ADD COLUMN IF NOT EXISTS actividad text,
  ADD COLUMN IF NOT EXISTS detalles text,
  ADD COLUMN IF NOT EXISTS fecha_recoge timestamptz,
  ADD COLUMN IF NOT EXISTS fecha_devuelve timestamptz,
  ADD COLUMN IF NOT EXISTS total numeric(10,2),
  ADD COLUMN IF NOT EXISTS a_cuenta numeric(10,2),
  ADD COLUMN IF NOT EXISTS garantia_tipo text,
  ADD COLUMN IF NOT EXISTS garantia_doc text,
  ADD COLUMN IF NOT EXISTS almacen_origen_id uuid REFERENCES public.ubicaciones(id),
  ADD COLUMN IF NOT EXISTS almacen_destino_id uuid REFERENCES public.ubicaciones(id),
  ADD COLUMN IF NOT EXISTS requiere_traslado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS traslado_id uuid;

-- Backfill numero_contrato para registros existentes
UPDATE public.alquileres
SET numero_contrato = LPAD(nextval('public.contrato_seq')::text, 6, '0')
WHERE numero_contrato IS NULL;

ALTER TABLE public.alquileres
  ALTER COLUMN numero_contrato SET NOT NULL,
  ALTER COLUMN numero_contrato SET DEFAULT LPAD(nextval('public.contrato_seq')::text, 6, '0');

CREATE UNIQUE INDEX IF NOT EXISTS ux_alquileres_numero_contrato
  ON public.alquileres(numero_contrato);

ALTER TABLE public.alquileres
  ADD CONSTRAINT chk_alquileres_garantia_tipo
  CHECK (garantia_tipo IS NULL OR garantia_tipo IN ('dni','brevete','pasaporte','otro'));

-- ============================================================
-- 4. NUEVA TABLA TRASLADOS
-- ============================================================
DO $$ BEGIN
  CREATE TYPE public.traslado_estado AS ENUM ('pendiente','en_transito','recepcionado','cancelado');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.traslados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  disfraz_id uuid NOT NULL REFERENCES public.disfraces(id),
  alquiler_id uuid REFERENCES public.alquileres(id),

  almacen_origen_id uuid NOT NULL REFERENCES public.ubicaciones(id),
  almacen_destino_id uuid NOT NULL REFERENCES public.ubicaciones(id),
  ubicacion_destino_final_id uuid REFERENCES public.ubicaciones(id),

  solicitado_por uuid NOT NULL,
  fecha_solicitud timestamptz NOT NULL DEFAULT now(),
  trasladado_por uuid,
  fecha_inicio_traslado timestamptz,
  recepcionado_por uuid,
  fecha_recepcion timestamptz,

  fecha_limite timestamptz NOT NULL,
  estado public.traslado_estado NOT NULL DEFAULT 'pendiente',
  prioridad public.orden_prioridad NOT NULL DEFAULT 'media',

  motivo text,
  notas text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_traslados_disfraz ON public.traslados(disfraz_id);
CREATE INDEX IF NOT EXISTS idx_traslados_alquiler ON public.traslados(alquiler_id);
CREATE INDEX IF NOT EXISTS idx_traslados_estado ON public.traslados(estado);
CREATE INDEX IF NOT EXISTS idx_traslados_fecha_limite ON public.traslados(fecha_limite);

-- FK desde alquileres a traslados (después de crear la tabla)
ALTER TABLE public.alquileres
  DROP CONSTRAINT IF EXISTS fk_alquileres_traslado;
ALTER TABLE public.alquileres
  ADD CONSTRAINT fk_alquileres_traslado
  FOREIGN KEY (traslado_id) REFERENCES public.traslados(id);

-- RLS
ALTER TABLE public.traslados ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "traslados_select" ON public.traslados;
CREATE POLICY "traslados_select" ON public.traslados FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "traslados_insert" ON public.traslados;
CREATE POLICY "traslados_insert" ON public.traslados FOR INSERT TO authenticated
  WITH CHECK (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_permission(auth.uid(), 'traslados', 'write')
    OR has_permission(auth.uid(), 'alquileres', 'write')
  );

DROP POLICY IF EXISTS "traslados_update" ON public.traslados;
CREATE POLICY "traslados_update" ON public.traslados FOR UPDATE TO authenticated
  USING (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_permission(auth.uid(), 'traslados', 'write')
  );

-- Trigger updated_at
DROP TRIGGER IF EXISTS trg_updated_at_traslados ON public.traslados;
CREATE TRIGGER trg_updated_at_traslados
  BEFORE UPDATE ON public.traslados
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Trigger auditoría
CREATE OR REPLACE FUNCTION public.fn_audit_traslados_trigger()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('traslados', NEW.id, 'CREATE', NULL, to_jsonb(NEW), auth.uid());
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('traslados', NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_traslados ON public.traslados;
CREATE TRIGGER trg_audit_traslados
  AFTER INSERT OR UPDATE ON public.traslados
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_traslados_trigger();

-- ============================================================
-- 5. VALIDACIÓN DE ALQUILERES (BEFORE INSERT)
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_validate_alquiler_disponible()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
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
  IF v_disfraz.estado_alquiler <> 'disponible' THEN
    RAISE EXCEPTION 'El disfraz no está disponible (estado actual: %)', v_disfraz.estado_alquiler;
  END IF;

  IF NEW.requiere_traslado = true AND NEW.estado <> 'reservado' THEN
    RAISE EXCEPTION 'Un alquiler con traslado debe iniciar en estado reservado';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_alquiler_disponible ON public.alquileres;
CREATE TRIGGER trg_validate_alquiler_disponible
  BEFORE INSERT ON public.alquileres
  FOR EACH ROW EXECUTE FUNCTION public.fn_validate_alquiler_disponible();

-- ============================================================
-- 6. AL RECEPCIONAR TRASLADO: mover disfraz + activar alquiler
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_traslado_aplicar_recepcion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  -- pendiente -> en_transito : registrar movimiento de salida (transferencia)
  IF OLD.estado = 'pendiente' AND NEW.estado = 'en_transito' THEN
    INSERT INTO public.movimientos (disfraz_id, tipo, ubicacion_origen_id, motivo, user_id)
    VALUES (
      NEW.disfraz_id,
      'transferencia',
      (SELECT ubicacion_id FROM public.disfraces WHERE id = NEW.disfraz_id),
      'Traslado interno iniciado',
      COALESCE(NEW.trasladado_por, auth.uid())
    );
  END IF;

  -- en_transito -> recepcionado : actualizar ubicación + movimiento + activar alquiler
  IF OLD.estado IN ('pendiente','en_transito') AND NEW.estado = 'recepcionado' THEN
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
  IF OLD.estado IN ('pendiente','en_transito') AND NEW.estado = 'cancelado' THEN
    IF NEW.alquiler_id IS NOT NULL THEN
      UPDATE public.alquileres
      SET estado = 'devuelto', fecha_devolucion_real = now(), updated_at = now()
      WHERE id = NEW.alquiler_id AND estado IN ('reservado','activo');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_traslado_aplicar_recepcion ON public.traslados;
CREATE TRIGGER trg_traslado_aplicar_recepcion
  AFTER UPDATE ON public.traslados
  FOR EACH ROW EXECUTE FUNCTION public.fn_traslado_aplicar_recepcion();

-- ============================================================
-- 7. PERMISOS: alquileres + traslados
-- ============================================================
INSERT INTO public.permissions (module, action)
VALUES
  ('alquileres','read'),('alquileres','write'),
  ('traslados','read'),('traslados','write')
ON CONFLICT DO NOTHING;

-- Asignar los nuevos permisos al rol "Administrador" si existe
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.nombre IN ('Administrador','admin','Admin')
  AND p.module IN ('alquileres','traslados')
ON CONFLICT DO NOTHING;
