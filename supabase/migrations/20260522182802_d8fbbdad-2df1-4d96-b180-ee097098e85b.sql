
-- 1. has_permission helper (SECURITY DEFINER, fixed search_path)
CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _module text, _action text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.get_user_permissions(_user_id) gp
    WHERE gp.module = _module AND gp.action = _action
  );
$$;

REVOKE EXECUTE ON FUNCTION public.has_permission(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text, text) TO authenticated;

-- Revoke anon execution on existing security-definer helpers
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_user_permissions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_permissions(uuid) TO authenticated;

-- 2. CLIENTES: restringir SELECT a admin + staff con permisos operativos
DROP POLICY IF EXISTS auth_select_clientes ON public.clientes;
DROP POLICY IF EXISTS auth_insert_clientes ON public.clientes;
DROP POLICY IF EXISTS auth_update_clientes ON public.clientes;

CREATE POLICY clientes_select_staff ON public.clientes
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_permission(auth.uid(), 'inventario', 'read')
  OR public.has_permission(auth.uid(), 'inventario', 'write')
  OR public.has_permission(auth.uid(), 'recepcion', 'read')
  OR public.has_permission(auth.uid(), 'recepcion', 'write')
);

CREATE POLICY clientes_insert_staff ON public.clientes
FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_permission(auth.uid(), 'inventario', 'write')
  OR public.has_permission(auth.uid(), 'recepcion', 'write')
);

CREATE POLICY clientes_update_staff ON public.clientes
FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_permission(auth.uid(), 'inventario', 'write')
  OR public.has_permission(auth.uid(), 'recepcion', 'write')
);

-- 3. AUDIT_LOG: sólo admin puede leer
DROP POLICY IF EXISTS auth_select_audit ON public.audit_log;
DROP POLICY IF EXISTS auth_insert_audit ON public.audit_log;

CREATE POLICY audit_select_admin ON public.audit_log
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Insert sigue siendo libre para authenticated (lo hacen los triggers en nombre del usuario)
CREATE POLICY audit_insert_authenticated ON public.audit_log
FOR INSERT TO authenticated
WITH CHECK (auth.uid() IS NOT NULL);

-- 4. USER_PERMISSIONS: sólo admin o el propio usuario
DROP POLICY IF EXISTS authenticated_select_user_permissions ON public.user_permissions;

CREATE POLICY user_permissions_select_self_or_admin ON public.user_permissions
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR public.has_role(auth.uid(), 'admin'::app_role)
);

-- 5. Endurecer políticas always-true en escritura (auth.uid() IS NOT NULL en vez de true)
-- alquileres
DROP POLICY IF EXISTS auth_insert_alquileres ON public.alquileres;
DROP POLICY IF EXISTS auth_update_alquileres ON public.alquileres;
CREATE POLICY auth_insert_alquileres ON public.alquileres
FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY auth_update_alquileres ON public.alquileres
FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);

-- disfraces
DROP POLICY IF EXISTS auth_insert_disfraces ON public.disfraces;
DROP POLICY IF EXISTS auth_update_disfraces ON public.disfraces;
CREATE POLICY auth_insert_disfraces ON public.disfraces
FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY auth_update_disfraces ON public.disfraces
FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);

-- movimientos
DROP POLICY IF EXISTS auth_insert_movimientos ON public.movimientos;
CREATE POLICY auth_insert_movimientos ON public.movimientos
FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

-- ordenes_lavanderia
DROP POLICY IF EXISTS auth_insert_ordenes_lavanderia ON public.ordenes_lavanderia;
DROP POLICY IF EXISTS auth_update_ordenes_lavanderia ON public.ordenes_lavanderia;
CREATE POLICY auth_insert_ordenes_lavanderia ON public.ordenes_lavanderia
FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY auth_update_ordenes_lavanderia ON public.ordenes_lavanderia
FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);

-- ordenes_taller
DROP POLICY IF EXISTS auth_insert_ordenes_taller ON public.ordenes_taller;
DROP POLICY IF EXISTS auth_update_ordenes_taller ON public.ordenes_taller;
CREATE POLICY auth_insert_ordenes_taller ON public.ordenes_taller
FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY auth_update_ordenes_taller ON public.ordenes_taller
FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);

-- piezas
DROP POLICY IF EXISTS auth_insert_piezas ON public.piezas;
DROP POLICY IF EXISTS auth_update_piezas ON public.piezas;
DROP POLICY IF EXISTS auth_delete_piezas ON public.piezas;
CREATE POLICY auth_insert_piezas ON public.piezas
FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY auth_update_piezas ON public.piezas
FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);
CREATE POLICY auth_delete_piezas ON public.piezas
FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);

-- qrcodes
DROP POLICY IF EXISTS auth_insert_qrcodes ON public.qrcodes;
DROP POLICY IF EXISTS auth_update_qrcodes ON public.qrcodes;
CREATE POLICY auth_insert_qrcodes ON public.qrcodes
FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY auth_update_qrcodes ON public.qrcodes
FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);

-- ubicaciones
DROP POLICY IF EXISTS auth_insert_ubicaciones ON public.ubicaciones;
DROP POLICY IF EXISTS auth_update_ubicaciones ON public.ubicaciones;
CREATE POLICY auth_insert_ubicaciones ON public.ubicaciones
FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY auth_update_ubicaciones ON public.ubicaciones
FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);

-- 6. fn_protect_sku: fijar search_path
CREATE OR REPLACE FUNCTION public.fn_protect_sku()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.sku IS NOT NULL AND OLD.sku <> ''
     AND (NEW.sku IS NULL OR NEW.sku = '') THEN
    NEW.sku := OLD.sku;
  END IF;
  RETURN NEW;
END;
$function$;
