
-- 1. Expand profiles table
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS apellidos text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS celular text;

-- 2. Create roles table (predefined profiles)
CREATE TABLE public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL UNIQUE,
  descripcion text,
  es_sistema boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_select_roles" ON public.roles FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin_insert_roles" ON public.roles FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin_update_roles" ON public.roles FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- 3. Create permissions table
CREATE TABLE public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module text NOT NULL,
  action text NOT NULL,
  UNIQUE(module, action)
);
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_select_permissions" ON public.permissions FOR SELECT TO authenticated USING (true);

-- 4. Create role_permissions table
CREATE TABLE public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid REFERENCES public.roles(id) ON DELETE CASCADE NOT NULL,
  permission_id uuid REFERENCES public.permissions(id) ON DELETE CASCADE NOT NULL,
  UNIQUE(role_id, permission_id)
);
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_select_role_permissions" ON public.role_permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin_insert_role_permissions" ON public.role_permissions FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin_update_role_permissions" ON public.role_permissions FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin_delete_role_permissions" ON public.role_permissions FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- 5. Create user_permissions table (override per user)
CREATE TABLE public.user_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  permission_id uuid REFERENCES public.permissions(id) ON DELETE CASCADE NOT NULL,
  UNIQUE(user_id, permission_id)
);
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_select_user_permissions" ON public.user_permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin_insert_user_permissions" ON public.user_permissions FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin_update_user_permissions" ON public.user_permissions FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin_delete_user_permissions" ON public.user_permissions FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- 6. Add role_id to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role_id uuid REFERENCES public.roles(id);

-- 7. Insert permissions for all modules
INSERT INTO public.permissions (module, action) VALUES
  ('inventario','read'),('inventario','write'),
  ('ubicaciones','read'),('ubicaciones','write'),
  ('movimientos','read'),('movimientos','write'),
  ('recepcion','read'),('recepcion','write'),
  ('lavanderia','read'),('lavanderia','write'),
  ('taller','read'),('taller','write'),
  ('usuarios','read'),('usuarios','write');

-- 8. Insert predefined roles
INSERT INTO public.roles (nombre, descripcion) VALUES
  ('Recepción','Gestiona recepción de disfraces'),
  ('Lavandería','Gestiona lavado de disfraces'),
  ('Taller','Gestiona reparaciones'),
  ('Almacén','Gestiona inventario y ubicaciones'),
  ('Administración','Acceso total al sistema');

-- 9. Assign permissions to roles
-- Administración: all permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r, public.permissions p WHERE r.nombre = 'Administración';

-- Almacén: inventario r/w, ubicaciones r/w, movimientos r/w
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r, public.permissions p
WHERE r.nombre = 'Almacén' AND (
  (p.module = 'inventario') OR
  (p.module = 'ubicaciones') OR
  (p.module = 'movimientos')
);

-- Recepción: recepcion r/w, inventario read, movimientos read
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r, public.permissions p
WHERE r.nombre = 'Recepción' AND (
  (p.module = 'recepcion') OR
  (p.module = 'inventario' AND p.action = 'read') OR
  (p.module = 'movimientos' AND p.action = 'read')
);

-- Lavandería: lavanderia r/w, inventario read
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r, public.permissions p
WHERE r.nombre = 'Lavandería' AND (
  (p.module = 'lavanderia') OR
  (p.module = 'inventario' AND p.action = 'read')
);

-- Taller: taller r/w, inventario read
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r, public.permissions p
WHERE r.nombre = 'Taller' AND (
  (p.module = 'taller') OR
  (p.module = 'inventario' AND p.action = 'read')
);

-- 10. Create a security definer function to get user effective permissions
CREATE OR REPLACE FUNCTION public.get_user_permissions(_user_id uuid)
RETURNS TABLE(module text, action text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- User-level overrides take priority; if none exist, fall back to role permissions
  SELECT DISTINCT p.module, p.action
  FROM public.user_permissions up
  JOIN public.permissions p ON p.id = up.permission_id
  WHERE up.user_id = _user_id
  UNION
  SELECT DISTINCT p.module, p.action
  FROM public.profiles pr
  JOIN public.role_permissions rp ON rp.role_id = pr.role_id
  JOIN public.permissions p ON p.id = rp.permission_id
  WHERE pr.id = _user_id
  AND NOT EXISTS (SELECT 1 FROM public.user_permissions WHERE user_id = _user_id)
$$;
