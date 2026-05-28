
-- alquileres
DROP POLICY IF EXISTS auth_insert_alquileres ON public.alquileres;
DROP POLICY IF EXISTS auth_update_alquileres ON public.alquileres;
CREATE POLICY alquileres_insert_staff ON public.alquileres FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'alquileres', 'write'));
CREATE POLICY alquileres_update_staff ON public.alquileres FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'alquileres', 'write'));

-- piezas
DROP POLICY IF EXISTS auth_insert_piezas ON public.piezas;
DROP POLICY IF EXISTS auth_update_piezas ON public.piezas;
DROP POLICY IF EXISTS auth_delete_piezas ON public.piezas;
CREATE POLICY piezas_insert_staff ON public.piezas FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'inventario', 'write'));
CREATE POLICY piezas_update_staff ON public.piezas FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'inventario', 'write'));
CREATE POLICY piezas_delete_staff ON public.piezas FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'inventario', 'write'));

-- qrcodes
DROP POLICY IF EXISTS auth_insert_qrcodes ON public.qrcodes;
DROP POLICY IF EXISTS auth_update_qrcodes ON public.qrcodes;
CREATE POLICY qrcodes_insert_staff ON public.qrcodes FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'inventario', 'write'));
CREATE POLICY qrcodes_update_staff ON public.qrcodes FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'inventario', 'write'));

-- ubicaciones
DROP POLICY IF EXISTS auth_insert_ubicaciones ON public.ubicaciones;
DROP POLICY IF EXISTS auth_update_ubicaciones ON public.ubicaciones;
CREATE POLICY ubicaciones_insert_staff ON public.ubicaciones FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'inventario', 'write'));
CREATE POLICY ubicaciones_update_staff ON public.ubicaciones FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_permission(auth.uid(), 'inventario', 'write'));
