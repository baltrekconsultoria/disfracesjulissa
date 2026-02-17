
-- Clean slate: drop everything
DROP TABLE IF EXISTS public.audit_log CASCADE;
DROP TABLE IF EXISTS public.piezas CASCADE;
DROP TABLE IF EXISTS public.disfraces CASCADE;
DROP TABLE IF EXISTS public.ubicaciones CASCADE;

DROP TYPE IF EXISTS public.disfraz_categoria CASCADE;
DROP TYPE IF EXISTS public.disfraz_estado CASCADE;
DROP TYPE IF EXISTS public.disfraz_genero CASCADE;
DROP TYPE IF EXISTS public.disfraz_condicion CASCADE;
DROP TYPE IF EXISTS public.ubicacion_tipo CASCADE;
DROP TYPE IF EXISTS public.pieza_estado CASCADE;
DROP TYPE IF EXISTS public.audit_accion CASCADE;

DROP FUNCTION IF EXISTS public.compute_ubicacion_path() CASCADE;
DROP FUNCTION IF EXISTS public.fn_audit_trigger() CASCADE;
DROP FUNCTION IF EXISTS public.fn_audit_piezas_trigger() CASCADE;

-- Extension
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Enums
CREATE TYPE public.disfraz_categoria AS ENUM ('infantil', 'adulto', 'unisex', 'accesorios', 'otros');
CREATE TYPE public.disfraz_genero AS ENUM ('masculino', 'femenino', 'unisex');
CREATE TYPE public.disfraz_condicion AS ENUM ('nuevo', 'bueno', 'desgastado', 'dañado');
CREATE TYPE public.ubicacion_tipo AS ENUM ('almacen', 'piso', 'cuarto');
CREATE TYPE public.pieza_estado AS ENUM ('ok', 'dañado', 'perdido', 'en_reparacion');
CREATE TYPE public.audit_accion AS ENUM ('CREATE', 'UPDATE', 'SOFT_DELETE');

-- Ubicaciones
CREATE TABLE public.ubicaciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID REFERENCES public.ubicaciones(id) ON DELETE RESTRICT,
  tipo ubicacion_tipo NOT NULL,
  nombre TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  level INT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(parent_id, nombre)
);
CREATE INDEX idx_ubicaciones_parent ON public.ubicaciones(parent_id);
CREATE INDEX idx_ubicaciones_tipo ON public.ubicaciones(tipo);
CREATE INDEX idx_ubicaciones_path ON public.ubicaciones USING gin(path gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.compute_ubicacion_path()
RETURNS TRIGGER AS $$
DECLARE parent_path TEXT; parent_level INT;
BEGIN
  IF NEW.parent_id IS NULL THEN
    NEW.path := NEW.nombre; NEW.level := 0;
  ELSE
    SELECT path, level INTO parent_path, parent_level FROM public.ubicaciones WHERE id = NEW.parent_id;
    NEW.path := parent_path || ' > ' || NEW.nombre; NEW.level := parent_level + 1;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER trg_ubicacion_path BEFORE INSERT OR UPDATE ON public.ubicaciones FOR EACH ROW EXECUTE FUNCTION public.compute_ubicacion_path();
CREATE TRIGGER update_ubicaciones_updated_at BEFORE UPDATE ON public.ubicaciones FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Disfraces
CREATE TABLE public.disfraces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT UNIQUE NOT NULL,
  nombre TEXT NOT NULL,
  categoria disfraz_categoria NOT NULL DEFAULT 'otros',
  subcategoria TEXT,
  genero disfraz_genero NOT NULL DEFAULT 'unisex',
  talla TEXT,
  temporada TEXT,
  condicion_general disfraz_condicion NOT NULL DEFAULT 'nuevo',
  ubicacion_id UUID REFERENCES public.ubicaciones(id) ON DELETE RESTRICT,
  descripcion TEXT,
  imagen_url TEXT,
  notas TEXT,
  activo BOOLEAN NOT NULL DEFAULT true,
  fecha_alta TIMESTAMPTZ NOT NULL DEFAULT now(),
  deactivated_at TIMESTAMPTZ,
  deactivated_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_disfraces_sku ON public.disfraces(sku);
CREATE INDEX idx_disfraces_nombre ON public.disfraces USING gin(to_tsvector('spanish', nombre));
CREATE INDEX idx_disfraces_categoria ON public.disfraces(categoria);
CREATE INDEX idx_disfraces_condicion ON public.disfraces(condicion_general);
CREATE INDEX idx_disfraces_ubicacion ON public.disfraces(ubicacion_id);
CREATE INDEX idx_disfraces_activo ON public.disfraces(activo);
CREATE INDEX idx_disfraces_activo_condicion ON public.disfraces(activo, condicion_general);
CREATE INDEX idx_disfraces_genero ON public.disfraces(genero);
CREATE TRIGGER update_disfraces_updated_at BEFORE UPDATE ON public.disfraces FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Piezas
CREATE TABLE public.piezas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  disfraz_id UUID NOT NULL REFERENCES public.disfraces(id) ON DELETE CASCADE,
  nombre_pieza TEXT NOT NULL,
  estado_pieza pieza_estado NOT NULL DEFAULT 'ok',
  observaciones TEXT,
  orden INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_piezas_disfraz ON public.piezas(disfraz_id);
CREATE INDEX idx_piezas_estado ON public.piezas(estado_pieza);
CREATE TRIGGER update_piezas_updated_at BEFORE UPDATE ON public.piezas FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Audit log
CREATE TABLE public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entidad TEXT NOT NULL,
  entidad_id UUID NOT NULL,
  accion audit_accion NOT NULL,
  antes JSONB,
  despues JSONB,
  user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_entidad ON public.audit_log(entidad, entidad_id);
CREATE INDEX idx_audit_accion ON public.audit_log(accion);
CREATE INDEX idx_audit_created ON public.audit_log(created_at DESC);

-- Audit trigger functions
CREATE OR REPLACE FUNCTION public.fn_audit_trigger()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues) VALUES (TG_TABLE_NAME, NEW.id, 'CREATE', NULL, to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.activo = true AND NEW.activo = false THEN
      INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues) VALUES (TG_TABLE_NAME, NEW.id, 'SOFT_DELETE', to_jsonb(OLD), to_jsonb(NEW));
    ELSE
      INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues) VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW));
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE OR REPLACE FUNCTION public.fn_audit_piezas_trigger()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues) VALUES ('piezas', NEW.id, 'CREATE', NULL, to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues) VALUES ('piezas', NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER trg_audit_disfraces AFTER INSERT OR UPDATE ON public.disfraces FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();
CREATE TRIGGER trg_audit_ubicaciones AFTER INSERT OR UPDATE ON public.ubicaciones FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();
CREATE TRIGGER trg_audit_piezas AFTER INSERT OR UPDATE ON public.piezas FOR EACH ROW EXECUTE FUNCTION public.fn_audit_piezas_trigger();

-- RLS
ALTER TABLE public.disfraces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.piezas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ubicaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "public_select_disfraces" ON public.disfraces FOR SELECT USING (true);
CREATE POLICY "public_insert_disfraces" ON public.disfraces FOR INSERT WITH CHECK (true);
CREATE POLICY "public_update_disfraces" ON public.disfraces FOR UPDATE USING (true);
CREATE POLICY "public_select_piezas" ON public.piezas FOR SELECT USING (true);
CREATE POLICY "public_insert_piezas" ON public.piezas FOR INSERT WITH CHECK (true);
CREATE POLICY "public_update_piezas" ON public.piezas FOR UPDATE USING (true);
CREATE POLICY "public_delete_piezas" ON public.piezas FOR DELETE USING (true);
CREATE POLICY "public_select_ubicaciones" ON public.ubicaciones FOR SELECT USING (true);
CREATE POLICY "public_insert_ubicaciones" ON public.ubicaciones FOR INSERT WITH CHECK (true);
CREATE POLICY "public_update_ubicaciones" ON public.ubicaciones FOR UPDATE USING (true);
CREATE POLICY "public_select_audit" ON public.audit_log FOR SELECT USING (true);
CREATE POLICY "public_insert_audit" ON public.audit_log FOR INSERT WITH CHECK (true);

-- Seed ubicaciones
INSERT INTO public.ubicaciones (id, parent_id, tipo, nombre) VALUES ('a0000000-0000-0000-0000-000000000001', NULL, 'almacen', 'Almacén Principal');
INSERT INTO public.ubicaciones (id, parent_id, tipo, nombre) VALUES ('a0000000-0000-0000-0000-000000000010', 'a0000000-0000-0000-0000-000000000001', 'piso', 'Piso 1'), ('a0000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000001', 'piso', 'Piso 2');
INSERT INTO public.ubicaciones (id, parent_id, tipo, nombre) VALUES ('a0000000-0000-0000-0000-000000000100', 'a0000000-0000-0000-0000-000000000010', 'cuarto', 'Cuarto A'), ('a0000000-0000-0000-0000-000000000101', 'a0000000-0000-0000-0000-000000000010', 'cuarto', 'Cuarto B'), ('a0000000-0000-0000-0000-000000000110', 'a0000000-0000-0000-0000-000000000011', 'cuarto', 'Cuarto C');
