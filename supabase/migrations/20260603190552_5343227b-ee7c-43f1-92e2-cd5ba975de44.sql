
-- 1) disfraz_fotos: remove anonymous SELECT, require authenticated
DROP POLICY IF EXISTS public_select_disfraz_fotos ON public.disfraz_fotos;
CREATE POLICY auth_select_disfraz_fotos ON public.disfraz_fotos
  FOR SELECT TO authenticated USING (true);

-- 2) alquileres: restrict SELECT to roles that actually use rental data
DROP POLICY IF EXISTS auth_select_alquileres ON public.alquileres;
CREATE POLICY alquileres_select_staff ON public.alquileres
  FOR SELECT TO authenticated USING (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_permission(auth.uid(), 'alquileres', 'read')
    OR has_permission(auth.uid(), 'alquileres', 'write')
    OR has_permission(auth.uid(), 'recepcion', 'read')
    OR has_permission(auth.uid(), 'recepcion', 'write')
    OR has_permission(auth.uid(), 'traslados', 'read')
    OR has_permission(auth.uid(), 'traslados', 'write')
    OR has_permission(auth.uid(), 'inventario', 'read')
    OR has_permission(auth.uid(), 'inventario', 'write')
  );
