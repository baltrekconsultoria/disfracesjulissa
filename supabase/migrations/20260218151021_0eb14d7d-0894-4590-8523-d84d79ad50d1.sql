
-- 1. Enum para roles
CREATE TYPE public.app_role AS ENUM ('admin', 'usuario');

-- 2. Tabla profiles
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  dni TEXT NOT NULL UNIQUE,
  nombre_completo TEXT NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- 3. Tabla user_roles
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  UNIQUE(user_id, role)
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- 4. Función SECURITY DEFINER para verificar roles sin recursión
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

-- 5. Trigger para updated_at en profiles
CREATE TRIGGER update_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- 6. Función para crear perfil automáticamente al registrar usuario
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, dni, nombre_completo)
  VALUES (
    NEW.id,
    REPLACE(SPLIT_PART(NEW.email, '@', 1), ' ', ''),
    COALESCE(NEW.raw_user_meta_data->>'nombre_completo', 'Sin nombre')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user();

-- 7. RLS policies para profiles
CREATE POLICY "Users can view own profile"
ON public.profiles FOR SELECT
TO authenticated
USING (id = auth.uid());

CREATE POLICY "Admins can view all profiles"
ON public.profiles FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can insert profiles"
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update profiles"
ON public.profiles FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- 8. RLS policies para user_roles
CREATE POLICY "Authenticated can view roles"
ON public.user_roles FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "Admins can insert roles"
ON public.user_roles FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update roles"
ON public.user_roles FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete roles"
ON public.user_roles FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- 9. Actualizar RLS de tablas existentes para requerir autenticación
-- Primero eliminar las políticas públicas actuales y reemplazarlas

-- disfraces
DROP POLICY IF EXISTS "public_select_disfraces" ON public.disfraces;
DROP POLICY IF EXISTS "public_insert_disfraces" ON public.disfraces;
DROP POLICY IF EXISTS "public_update_disfraces" ON public.disfraces;

CREATE POLICY "auth_select_disfraces" ON public.disfraces
FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_disfraces" ON public.disfraces
FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_disfraces" ON public.disfraces
FOR UPDATE TO authenticated USING (true);

-- piezas
DROP POLICY IF EXISTS "public_select_piezas" ON public.piezas;
DROP POLICY IF EXISTS "public_insert_piezas" ON public.piezas;
DROP POLICY IF EXISTS "public_update_piezas" ON public.piezas;
DROP POLICY IF EXISTS "public_delete_piezas" ON public.piezas;

CREATE POLICY "auth_select_piezas" ON public.piezas
FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_piezas" ON public.piezas
FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_piezas" ON public.piezas
FOR UPDATE TO authenticated USING (true);
CREATE POLICY "auth_delete_piezas" ON public.piezas
FOR DELETE TO authenticated USING (true);

-- ubicaciones
DROP POLICY IF EXISTS "public_select_ubicaciones" ON public.ubicaciones;
DROP POLICY IF EXISTS "public_insert_ubicaciones" ON public.ubicaciones;
DROP POLICY IF EXISTS "public_update_ubicaciones" ON public.ubicaciones;

CREATE POLICY "auth_select_ubicaciones" ON public.ubicaciones
FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_ubicaciones" ON public.ubicaciones
FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_ubicaciones" ON public.ubicaciones
FOR UPDATE TO authenticated USING (true);

-- qrcodes
DROP POLICY IF EXISTS "public_select_qrcodes" ON public.qrcodes;
DROP POLICY IF EXISTS "public_insert_qrcodes" ON public.qrcodes;
DROP POLICY IF EXISTS "public_update_qrcodes" ON public.qrcodes;

CREATE POLICY "auth_select_qrcodes" ON public.qrcodes
FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_qrcodes" ON public.qrcodes
FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_qrcodes" ON public.qrcodes
FOR UPDATE TO authenticated USING (true);

-- audit_log
DROP POLICY IF EXISTS "public_select_audit" ON public.audit_log;
DROP POLICY IF EXISTS "public_insert_audit" ON public.audit_log;

CREATE POLICY "auth_select_audit" ON public.audit_log
FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_audit" ON public.audit_log
FOR INSERT TO authenticated WITH CHECK (true);
