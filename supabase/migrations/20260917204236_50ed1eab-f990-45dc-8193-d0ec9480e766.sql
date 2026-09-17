DROP POLICY IF EXISTS pagos_insert_permiso ON public.alquiler_pagos;
DROP POLICY IF EXISTS pagos_update_permiso ON public.alquiler_pagos;

CREATE POLICY pagos_insert_permiso ON public.alquiler_pagos
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_permission(auth.uid(), 'alquileres', 'write'));

CREATE POLICY pagos_update_permiso ON public.alquiler_pagos
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_permission(auth.uid(), 'alquileres', 'write'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_permission(auth.uid(), 'alquileres', 'write'));