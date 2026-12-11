CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE TABLE public.staff(user_id uuid PRIMARY KEY,admin boolean,active boolean);
CREATE FUNCTION public.has_role(u uuid,r text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce((SELECT admin FROM public.staff WHERE user_id=u),false) $$;
CREATE FUNCTION public.is_active_staff(u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce((SELECT active FROM public.staff WHERE user_id=u),false) $$;
CREATE TABLE public.clientes(id uuid PRIMARY KEY,activo boolean,telefono text);
CREATE TABLE public.promociones(id uuid PRIMARY KEY);
GRANT USAGE ON SCHEMA public,auth TO authenticated,anon;
