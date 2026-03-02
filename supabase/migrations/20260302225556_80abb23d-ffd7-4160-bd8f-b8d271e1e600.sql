
-- =============================================
-- ENUMS
-- =============================================
CREATE TYPE public.movimiento_tipo AS ENUM (
  'entrada', 'salida', 'transferencia',
  'envio_lavanderia', 'retorno_lavanderia',
  'envio_taller', 'retorno_taller'
);

CREATE TYPE public.alquiler_estado AS ENUM (
  'reservado', 'activo', 'devuelto', 'vencido'
);

CREATE TYPE public.orden_lavanderia_estado AS ENUM (
  'pendiente', 'en_proceso', 'completado'
);

CREATE TYPE public.orden_lavanderia_prioridad AS ENUM (
  'normal', 'urgente'
);

CREATE TYPE public.orden_taller_estado AS ENUM (
  'pendiente', 'en_reparacion', 'completado'
);

CREATE TYPE public.orden_taller_tipo_trabajo AS ENUM (
  'costura', 'parche', 'reemplazo', 'limpieza_profunda', 'otro'
);

CREATE TYPE public.orden_taller_origen AS ENUM (
  'lavanderia', 'devolucion', 'inspeccion'
);

-- =============================================
-- TABLA: movimientos
-- =============================================
CREATE TABLE public.movimientos (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  disfraz_id UUID NOT NULL REFERENCES public.disfraces(id),
  tipo public.movimiento_tipo NOT NULL,
  ubicacion_origen_id UUID REFERENCES public.ubicaciones(id),
  ubicacion_destino_id UUID REFERENCES public.ubicaciones(id),
  motivo TEXT,
  user_id UUID NOT NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.movimientos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_select_movimientos" ON public.movimientos FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_movimientos" ON public.movimientos FOR INSERT TO authenticated WITH CHECK (true);

CREATE TRIGGER trg_audit_movimientos
  AFTER INSERT ON public.movimientos
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_piezas_trigger();

-- Use a dedicated audit function for movimientos since it has no 'activo' column
CREATE OR REPLACE FUNCTION public.fn_audit_movimientos_trigger()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
  VALUES ('movimientos', NEW.id, 'CREATE', NULL, to_jsonb(NEW), auth.uid());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_movimientos ON public.movimientos;
CREATE TRIGGER trg_audit_movimientos
  AFTER INSERT ON public.movimientos
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_movimientos_trigger();

CREATE INDEX idx_movimientos_disfraz ON public.movimientos(disfraz_id);
CREATE INDEX idx_movimientos_tipo ON public.movimientos(tipo);
CREATE INDEX idx_movimientos_created ON public.movimientos(created_at DESC);

-- =============================================
-- TABLA: clientes
-- =============================================
CREATE TABLE public.clientes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  nombre TEXT NOT NULL,
  dni TEXT,
  telefono TEXT,
  email TEXT,
  direccion TEXT,
  notas TEXT,
  activo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_select_clientes" ON public.clientes FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_clientes" ON public.clientes FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_clientes" ON public.clientes FOR UPDATE TO authenticated USING (true);

CREATE TRIGGER trg_audit_clientes
  AFTER INSERT OR UPDATE ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

CREATE TRIGGER trg_updated_at_clientes
  BEFORE UPDATE ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =============================================
-- TABLA: alquileres
-- =============================================
CREATE TABLE public.alquileres (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  disfraz_id UUID NOT NULL REFERENCES public.disfraces(id),
  cliente_id UUID NOT NULL REFERENCES public.clientes(id),
  fecha_salida TIMESTAMPTZ NOT NULL DEFAULT now(),
  fecha_devolucion_esperada TIMESTAMPTZ,
  fecha_devolucion_real TIMESTAMPTZ,
  estado public.alquiler_estado NOT NULL DEFAULT 'activo',
  monto NUMERIC(10,2),
  garantia NUMERIC(10,2),
  notas TEXT,
  user_id UUID NOT NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.alquileres ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_select_alquileres" ON public.alquileres FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_alquileres" ON public.alquileres FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_alquileres" ON public.alquileres FOR UPDATE TO authenticated USING (true);

CREATE TRIGGER trg_audit_alquileres
  AFTER INSERT OR UPDATE ON public.alquileres
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

CREATE TRIGGER trg_updated_at_alquileres
  BEFORE UPDATE ON public.alquileres
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_alquileres_disfraz ON public.alquileres(disfraz_id);
CREATE INDEX idx_alquileres_cliente ON public.alquileres(cliente_id);
CREATE INDEX idx_alquileres_estado ON public.alquileres(estado);

-- =============================================
-- TABLA: ordenes_lavanderia
-- =============================================
CREATE TABLE public.ordenes_lavanderia (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  disfraz_id UUID NOT NULL REFERENCES public.disfraces(id),
  fecha_ingreso TIMESTAMPTZ NOT NULL DEFAULT now(),
  fecha_salida_estimada TIMESTAMPTZ,
  fecha_salida_real TIMESTAMPTZ,
  estado public.orden_lavanderia_estado NOT NULL DEFAULT 'pendiente',
  comentarios TEXT,
  prioridad public.orden_lavanderia_prioridad NOT NULL DEFAULT 'normal',
  tipo_lavado TEXT,
  user_id UUID NOT NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ordenes_lavanderia ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_select_ordenes_lavanderia" ON public.ordenes_lavanderia FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_ordenes_lavanderia" ON public.ordenes_lavanderia FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_ordenes_lavanderia" ON public.ordenes_lavanderia FOR UPDATE TO authenticated USING (true);

CREATE TRIGGER trg_audit_ordenes_lavanderia
  AFTER INSERT OR UPDATE ON public.ordenes_lavanderia
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

CREATE TRIGGER trg_updated_at_ordenes_lavanderia
  BEFORE UPDATE ON public.ordenes_lavanderia
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_ordenes_lavanderia_disfraz ON public.ordenes_lavanderia(disfraz_id);
CREATE INDEX idx_ordenes_lavanderia_estado ON public.ordenes_lavanderia(estado);

-- =============================================
-- TABLA: ordenes_taller
-- =============================================
CREATE TABLE public.ordenes_taller (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  disfraz_id UUID NOT NULL REFERENCES public.disfraces(id),
  pieza_id UUID REFERENCES public.piezas(id),
  fecha_ingreso TIMESTAMPTZ NOT NULL DEFAULT now(),
  fecha_salida_estimada TIMESTAMPTZ,
  fecha_salida_real TIMESTAMPTZ,
  estado public.orden_taller_estado NOT NULL DEFAULT 'pendiente',
  tipo_trabajo public.orden_taller_tipo_trabajo NOT NULL DEFAULT 'otro',
  comentarios TEXT,
  costo NUMERIC(10,2),
  origen public.orden_taller_origen NOT NULL DEFAULT 'inspeccion',
  user_id UUID NOT NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ordenes_taller ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_select_ordenes_taller" ON public.ordenes_taller FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_ordenes_taller" ON public.ordenes_taller FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_ordenes_taller" ON public.ordenes_taller FOR UPDATE TO authenticated USING (true);

CREATE TRIGGER trg_audit_ordenes_taller
  AFTER INSERT OR UPDATE ON public.ordenes_taller
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

CREATE TRIGGER trg_updated_at_ordenes_taller
  BEFORE UPDATE ON public.ordenes_taller
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_ordenes_taller_disfraz ON public.ordenes_taller(disfraz_id);
CREATE INDEX idx_ordenes_taller_estado ON public.ordenes_taller(estado);
CREATE INDEX idx_ordenes_taller_pieza ON public.ordenes_taller(pieza_id);

-- =============================================
-- REALTIME: habilitar para tablas clave
-- =============================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.movimientos;
ALTER PUBLICATION supabase_realtime ADD TABLE public.alquileres;
ALTER PUBLICATION supabase_realtime ADD TABLE public.ordenes_lavanderia;
ALTER PUBLICATION supabase_realtime ADD TABLE public.ordenes_taller;
