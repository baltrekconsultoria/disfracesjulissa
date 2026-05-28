
-- 1) Add exclude_from_metrics flag to profiles (replaces hardcoded DNI in edge functions)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS exclude_from_metrics boolean NOT NULL DEFAULT false;

-- Seed: mark the previously hardcoded user (DNI 72696484) as excluded
UPDATE public.profiles SET exclude_from_metrics = true WHERE dni = '72696484';

-- 2) Tighten write policies on core inventory tables to require explicit permissions

-- disfraces
DROP POLICY IF EXISTS auth_insert_disfraces ON public.disfraces;
DROP POLICY IF EXISTS auth_update_disfraces ON public.disfraces;
CREATE POLICY disfraces_insert_staff ON public.disfraces
  FOR INSERT TO authenticated
  WITH CHECK (
    has_role(auth.uid(),'admin'::app_role)
    OR has_permission(auth.uid(),'inventario','write')
  );
CREATE POLICY disfraces_update_staff ON public.disfraces
  FOR UPDATE TO authenticated
  USING (
    has_role(auth.uid(),'admin'::app_role)
    OR has_permission(auth.uid(),'inventario','write')
  );

-- movimientos (insert only; table has no UPDATE policy by design)
DROP POLICY IF EXISTS auth_insert_movimientos ON public.movimientos;
CREATE POLICY movimientos_insert_staff ON public.movimientos
  FOR INSERT TO authenticated
  WITH CHECK (
    has_role(auth.uid(),'admin'::app_role)
    OR has_permission(auth.uid(),'inventario','write')
    OR has_permission(auth.uid(),'recepcion','write')
    OR has_permission(auth.uid(),'traslados','write')
    OR has_permission(auth.uid(),'lavanderia','write')
    OR has_permission(auth.uid(),'taller','write')
  );

-- ordenes_lavanderia
DROP POLICY IF EXISTS auth_insert_ordenes_lavanderia ON public.ordenes_lavanderia;
DROP POLICY IF EXISTS auth_update_ordenes_lavanderia ON public.ordenes_lavanderia;
CREATE POLICY ordenes_lavanderia_insert_staff ON public.ordenes_lavanderia
  FOR INSERT TO authenticated
  WITH CHECK (
    has_role(auth.uid(),'admin'::app_role)
    OR has_permission(auth.uid(),'lavanderia','write')
    OR has_permission(auth.uid(),'recepcion','write')
  );
CREATE POLICY ordenes_lavanderia_update_staff ON public.ordenes_lavanderia
  FOR UPDATE TO authenticated
  USING (
    has_role(auth.uid(),'admin'::app_role)
    OR has_permission(auth.uid(),'lavanderia','write')
  );

-- ordenes_taller
DROP POLICY IF EXISTS auth_insert_ordenes_taller ON public.ordenes_taller;
DROP POLICY IF EXISTS auth_update_ordenes_taller ON public.ordenes_taller;
CREATE POLICY ordenes_taller_insert_staff ON public.ordenes_taller
  FOR INSERT TO authenticated
  WITH CHECK (
    has_role(auth.uid(),'admin'::app_role)
    OR has_permission(auth.uid(),'taller','write')
    OR has_permission(auth.uid(),'lavanderia','write')
    OR has_permission(auth.uid(),'recepcion','write')
  );
CREATE POLICY ordenes_taller_update_staff ON public.ordenes_taller
  FOR UPDATE TO authenticated
  USING (
    has_role(auth.uid(),'admin'::app_role)
    OR has_permission(auth.uid(),'taller','write')
  );
