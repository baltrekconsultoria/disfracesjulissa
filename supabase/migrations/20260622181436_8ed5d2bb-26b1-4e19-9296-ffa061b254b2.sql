
-- ============================================
-- MÓDULO TRANSFERENCIAS ENTRE ALMACENES
-- ============================================

-- Reusa enums existentes: traslado_estado, orden_prioridad

-- Secuencia y función para código autogenerado
CREATE SEQUENCE IF NOT EXISTS public.transferencias_codigo_seq START 1;

CREATE OR REPLACE FUNCTION public.fn_auto_transferencia_codigo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.codigo IS NULL OR TRIM(NEW.codigo) = '' THEN
    NEW.codigo := 'TR-' || LPAD(nextval('public.transferencias_codigo_seq')::TEXT, 6, '0');
  END IF;
  RETURN NEW;
END;
$$;

-- 1) Cabecera del lote
CREATE TABLE public.transferencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text UNIQUE NOT NULL,
  almacen_origen_id uuid NOT NULL REFERENCES public.ubicaciones(id),
  almacen_destino_id uuid NOT NULL REFERENCES public.ubicaciones(id),
  estado traslado_estado NOT NULL DEFAULT 'pendiente',
  prioridad orden_prioridad NOT NULL DEFAULT 'media',
  motivo text,
  notas text,
  fecha_limite timestamptz NOT NULL,
  total_items int NOT NULL DEFAULT 0,

  solicitado_por uuid NOT NULL,
  fecha_solicitud timestamptz NOT NULL DEFAULT now(),
  preparado_por uuid,
  fecha_preparado timestamptz,
  trasladado_por uuid,
  fecha_inicio_traslado timestamptz,
  recibido_en_destino_por uuid,
  fecha_recibido_destino timestamptz,
  recepcionado_por uuid,
  fecha_recepcion timestamptz,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transferencias_almacenes_distintos CHECK (almacen_origen_id <> almacen_destino_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.transferencias TO authenticated;
GRANT ALL ON public.transferencias TO service_role;
GRANT USAGE ON SEQUENCE public.transferencias_codigo_seq TO authenticated, service_role;

ALTER TABLE public.transferencias ENABLE ROW LEVEL SECURITY;

CREATE POLICY "transferencias_select" ON public.transferencias
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "transferencias_insert" ON public.transferencias
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = solicitado_por);
CREATE POLICY "transferencias_update" ON public.transferencias
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE INDEX idx_transferencias_estado ON public.transferencias(estado);
CREATE INDEX idx_transferencias_origen ON public.transferencias(almacen_origen_id);
CREATE INDEX idx_transferencias_destino ON public.transferencias(almacen_destino_id);
CREATE INDEX idx_transferencias_fecha_limite ON public.transferencias(fecha_limite);

CREATE TRIGGER trg_transferencias_codigo
  BEFORE INSERT ON public.transferencias
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_transferencia_codigo();

CREATE TRIGGER trg_transferencias_updated_at
  BEFORE UPDATE ON public.transferencias
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) Items del lote
CREATE TABLE public.transferencia_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transferencia_id uuid NOT NULL REFERENCES public.transferencias(id) ON DELETE CASCADE,
  disfraz_id uuid NOT NULL REFERENCES public.disfraces(id),
  ubicacion_origen_id uuid REFERENCES public.ubicaciones(id),
  ubicacion_destino_final_id uuid REFERENCES public.ubicaciones(id),
  recepcionado_at timestamptz,
  recepcionado_por uuid,
  observacion text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (transferencia_id, disfraz_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.transferencia_items TO authenticated;
GRANT ALL ON public.transferencia_items TO service_role;

ALTER TABLE public.transferencia_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "transferencia_items_select" ON public.transferencia_items
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "transferencia_items_insert" ON public.transferencia_items
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "transferencia_items_update" ON public.transferencia_items
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "transferencia_items_delete" ON public.transferencia_items
  FOR DELETE TO authenticated USING (true);

CREATE INDEX idx_transferencia_items_transferencia ON public.transferencia_items(transferencia_id);
CREATE INDEX idx_transferencia_items_disfraz ON public.transferencia_items(disfraz_id);

-- Mantener total_items denormalizado
CREATE OR REPLACE FUNCTION public.fn_transferencia_recount_items()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tid uuid;
BEGIN
  v_tid := COALESCE(NEW.transferencia_id, OLD.transferencia_id);
  UPDATE public.transferencias
    SET total_items = (SELECT count(*) FROM public.transferencia_items WHERE transferencia_id = v_tid),
        updated_at = now()
  WHERE id = v_tid;
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_transferencia_items_recount
  AFTER INSERT OR DELETE ON public.transferencia_items
  FOR EACH ROW EXECUTE FUNCTION public.fn_transferencia_recount_items();

-- 3) Comentarios por etapa
CREATE TABLE public.transferencia_comentarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transferencia_id uuid NOT NULL REFERENCES public.transferencias(id) ON DELETE CASCADE,
  rol text NOT NULL CHECK (rol IN ('solicitante','preparador','transportista','receptor_destino','recepcionista_final')),
  user_id uuid NOT NULL,
  comentario text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.transferencia_comentarios TO authenticated;
GRANT ALL ON public.transferencia_comentarios TO service_role;

ALTER TABLE public.transferencia_comentarios ENABLE ROW LEVEL SECURITY;

CREATE POLICY "transferencia_comentarios_select" ON public.transferencia_comentarios
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "transferencia_comentarios_insert" ON public.transferencia_comentarios
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE INDEX idx_transferencia_comentarios_tid ON public.transferencia_comentarios(transferencia_id);

-- 4) Trigger principal: aplica cambios físicos en disfraces + movimientos
CREATE OR REPLACE FUNCTION public.fn_transferencia_aplicar_estado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_transito_origen uuid;
  v_transito_destino uuid;
  v_item record;
  v_pendientes int;
BEGIN
  IF OLD.estado = NEW.estado THEN
    RETURN NEW;
  END IF;

  SELECT id INTO v_transito_origen
  FROM public.ubicaciones
  WHERE parent_id = NEW.almacen_origen_id AND nombre = 'EN TRÁNSITO' AND es_sistema = true
  LIMIT 1;

  SELECT id INTO v_transito_destino
  FROM public.ubicaciones
  WHERE parent_id = NEW.almacen_destino_id AND nombre = 'EN TRÁNSITO' AND es_sistema = true
  LIMIT 1;

  -- pendiente -> preparado : mover todos a EN TRÁNSITO origen
  IF OLD.estado = 'pendiente' AND NEW.estado = 'preparado' THEN
    IF v_transito_origen IS NULL THEN
      RAISE EXCEPTION 'No existe ubicación EN TRÁNSITO para almacén origen';
    END IF;
    FOR v_item IN SELECT disfraz_id FROM public.transferencia_items WHERE transferencia_id = NEW.id LOOP
      UPDATE public.disfraces SET ubicacion_id = v_transito_origen, updated_at = now()
      WHERE id = v_item.disfraz_id;
      INSERT INTO public.movimientos (disfraz_id, tipo, ubicacion_destino_id, motivo, user_id)
      VALUES (v_item.disfraz_id, 'transferencia', v_transito_origen,
              'Transferencia ' || NEW.codigo || ' preparada',
              COALESCE(NEW.preparado_por, auth.uid()));
    END LOOP;
  END IF;

  -- -> en_transito : registrar salida
  IF OLD.estado IN ('pendiente','preparado') AND NEW.estado = 'en_transito' THEN
    FOR v_item IN SELECT disfraz_id FROM public.transferencia_items WHERE transferencia_id = NEW.id LOOP
      INSERT INTO public.movimientos (disfraz_id, tipo, ubicacion_origen_id, motivo, user_id)
      VALUES (v_item.disfraz_id, 'transferencia',
              (SELECT ubicacion_id FROM public.disfraces WHERE id = v_item.disfraz_id),
              'Transferencia ' || NEW.codigo || ' iniciada',
              COALESCE(NEW.trasladado_por, auth.uid()));
    END LOOP;
  END IF;

  -- -> en_destino : llegó al almacén destino
  IF OLD.estado = 'en_transito' AND NEW.estado = 'en_destino' THEN
    IF v_transito_destino IS NULL THEN
      RAISE EXCEPTION 'No existe ubicación EN TRÁNSITO para almacén destino';
    END IF;
    FOR v_item IN SELECT disfraz_id FROM public.transferencia_items WHERE transferencia_id = NEW.id LOOP
      UPDATE public.disfraces SET ubicacion_id = v_transito_destino, updated_at = now()
      WHERE id = v_item.disfraz_id;
      INSERT INTO public.movimientos (disfraz_id, tipo, ubicacion_destino_id, motivo, user_id)
      VALUES (v_item.disfraz_id, 'transferencia', v_transito_destino,
              'Transferencia ' || NEW.codigo || ' llegó al destino',
              COALESCE(NEW.recibido_en_destino_por, auth.uid()));
    END LOOP;
  END IF;

  -- -> recepcionado : todos los items deben tener ubicación final
  IF OLD.estado IN ('pendiente','preparado','en_transito','en_destino') AND NEW.estado = 'recepcionado' THEN
    SELECT count(*) INTO v_pendientes
    FROM public.transferencia_items
    WHERE transferencia_id = NEW.id AND ubicacion_destino_final_id IS NULL;
    IF v_pendientes > 0 THEN
      RAISE EXCEPTION 'Faltan % items por recepcionar (sin ubicación final)', v_pendientes;
    END IF;

    FOR v_item IN
      SELECT disfraz_id, ubicacion_destino_final_id
      FROM public.transferencia_items WHERE transferencia_id = NEW.id
    LOOP
      UPDATE public.disfraces SET ubicacion_id = v_item.ubicacion_destino_final_id, updated_at = now()
      WHERE id = v_item.disfraz_id;
      INSERT INTO public.movimientos (disfraz_id, tipo, ubicacion_destino_id, motivo, user_id)
      VALUES (v_item.disfraz_id, 'transferencia', v_item.ubicacion_destino_final_id,
              'Transferencia ' || NEW.codigo || ' recepcionada',
              COALESCE(NEW.recepcionado_por, auth.uid()));
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_transferencia_aplicar_estado
  AFTER UPDATE OF estado ON public.transferencias
  FOR EACH ROW EXECUTE FUNCTION public.fn_transferencia_aplicar_estado();

-- 5) Auditoría
CREATE OR REPLACE FUNCTION public.fn_audit_transferencias_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('transferencias', NEW.id, 'CREATE', NULL, to_jsonb(NEW), auth.uid());
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_log(entidad, entidad_id, accion, antes, despues, user_id)
    VALUES ('transferencias', NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_audit_transferencias
  AFTER INSERT OR UPDATE ON public.transferencias
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit_transferencias_trigger();

-- 6) Permisos del módulo
INSERT INTO public.permissions (module, action) VALUES
  ('transferencias', 'ver'),
  ('transferencias', 'crear'),
  ('transferencias', 'gestionar'),
  ('transferencias', 'recepcionar')
ON CONFLICT DO NOTHING;

-- Otorgar al rol admin todos los permisos del módulo
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.nombre = 'admin' AND p.module = 'transferencias'
ON CONFLICT DO NOTHING;
