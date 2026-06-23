
-- Tighten RLS on transferencias & transferencia_items
DROP POLICY IF EXISTS transferencias_insert ON public.transferencias;
DROP POLICY IF EXISTS transferencias_update ON public.transferencias;
DROP POLICY IF EXISTS transferencia_items_insert ON public.transferencia_items;
DROP POLICY IF EXISTS transferencia_items_update ON public.transferencia_items;
DROP POLICY IF EXISTS transferencia_items_delete ON public.transferencia_items;

CREATE POLICY transferencias_insert ON public.transferencias
FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = solicitado_por
  AND (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_permission(auth.uid(), 'transferencias', 'crear')
    OR public.has_permission(auth.uid(), 'transferencias', 'gestionar')
  )
);

CREATE POLICY transferencias_update ON public.transferencias
FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_permission(auth.uid(), 'transferencias', 'gestionar')
  OR public.has_permission(auth.uid(), 'transferencias', 'recepcionar')
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_permission(auth.uid(), 'transferencias', 'gestionar')
  OR public.has_permission(auth.uid(), 'transferencias', 'recepcionar')
);

CREATE POLICY transferencia_items_insert ON public.transferencia_items
FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_permission(auth.uid(), 'transferencias', 'crear')
  OR public.has_permission(auth.uid(), 'transferencias', 'gestionar')
);

CREATE POLICY transferencia_items_update ON public.transferencia_items
FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_permission(auth.uid(), 'transferencias', 'gestionar')
  OR public.has_permission(auth.uid(), 'transferencias', 'recepcionar')
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_permission(auth.uid(), 'transferencias', 'gestionar')
  OR public.has_permission(auth.uid(), 'transferencias', 'recepcionar')
);

CREATE POLICY transferencia_items_delete ON public.transferencia_items
FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_permission(auth.uid(), 'transferencias', 'gestionar')
);
