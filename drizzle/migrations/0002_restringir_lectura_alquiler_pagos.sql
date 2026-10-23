DROP POLICY IF EXISTS pagos_select_autenticados ON public.alquiler_pagos;
CREATE POLICY pagos_select_staff ON public.alquiler_pagos
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.has_permission(auth.uid(), 'alquileres', 'read')
  OR public.has_permission(auth.uid(), 'alquileres', 'write')
  OR public.has_permission(auth.uid(), 'recepcion', 'read')
  OR public.has_permission(auth.uid(), 'recepcion', 'write')
);
-- ROLLBACK: DROP POLICY pagos_select_staff ON public.alquiler_pagos;
--           CREATE POLICY pagos_select_autenticados ON public.alquiler_pagos FOR SELECT TO authenticated USING (true);