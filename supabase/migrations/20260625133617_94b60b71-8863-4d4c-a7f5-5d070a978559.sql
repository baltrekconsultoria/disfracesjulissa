
CREATE INDEX IF NOT EXISTS idx_ubicaciones_path_activo ON public.ubicaciones (path) WHERE activo = true;
CREATE INDEX IF NOT EXISTS idx_ubicaciones_parent_activo ON public.ubicaciones (parent_id) WHERE activo = true;
CREATE INDEX IF NOT EXISTS idx_clientes_nombre_activo ON public.clientes (nombre) WHERE activo = true;
CREATE INDEX IF NOT EXISTS idx_clientes_dni_activo ON public.clientes (dni) WHERE activo = true AND dni IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_disfraces_created_activo ON public.disfraces (created_at DESC) WHERE activo = true;
CREATE INDEX IF NOT EXISTS idx_disfraces_ubicacion_activo ON public.disfraces (ubicacion_id) WHERE activo = true;
CREATE INDEX IF NOT EXISTS idx_alquileres_created ON public.alquileres (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alquileres_disfraz_estado ON public.alquileres (disfraz_id, estado);
CREATE INDEX IF NOT EXISTS idx_transferencia_items_tid ON public.transferencia_items (transferencia_id);
CREATE INDEX IF NOT EXISTS idx_traslados_disfraz_estado ON public.traslados (disfraz_id, estado);
