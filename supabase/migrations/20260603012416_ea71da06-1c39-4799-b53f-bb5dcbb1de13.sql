
-- 1) Restrict clientes SELECT to write-level staff only (admin + write on inventario/recepcion/alquileres).
-- Read-only users no longer see customer PII.
DROP POLICY IF EXISTS clientes_select_staff ON public.clientes;

CREATE POLICY clientes_select_pii_staff
ON public.clientes
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'admin'::app_role)
  OR has_permission(auth.uid(), 'alquileres', 'write')
  OR has_permission(auth.uid(), 'inventario', 'write')
  OR has_permission(auth.uid(), 'recepcion',  'write')
);

-- 2) Public-safe view (no PII) for read-only listings / pickers that only need the name.
CREATE OR REPLACE VIEW public.clientes_publico
WITH (security_invoker = true) AS
SELECT id, nombre, activo, created_at, updated_at
FROM public.clientes;

GRANT SELECT ON public.clientes_publico TO authenticated;

-- 3) Realtime: scope channel subscriptions by module permission.
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS realtime_authenticated_scoped ON realtime.messages;
CREATE POLICY realtime_authenticated_scoped
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR (topic LIKE 'movimientos%'        AND public.has_permission(auth.uid(), 'inventario', 'read'))
  OR (topic LIKE 'alquileres%'         AND public.has_permission(auth.uid(), 'alquileres', 'read'))
  OR (topic LIKE 'ordenes_lavanderia%' AND public.has_permission(auth.uid(), 'lavanderia', 'read'))
  OR (topic LIKE 'ordenes_taller%'     AND public.has_permission(auth.uid(), 'taller',     'read'))
  OR (topic LIKE 'traslados%'          AND public.has_permission(auth.uid(), 'traslados',  'read'))
  OR (topic LIKE 'recepcion%'          AND public.has_permission(auth.uid(), 'recepcion',  'read'))
);
