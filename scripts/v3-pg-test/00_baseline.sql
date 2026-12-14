\set ON_ERROR_STOP on
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
CREATE TYPE public.app_role AS ENUM ('admin','usuario');
CREATE TYPE public.alquiler_estado AS ENUM ('reservado','activo','devuelto','vencido','observado','perdido','anulado');
CREATE TYPE public.pieza_estado AS ENUM ('ok','dañado','perdido','en_reparacion');
CREATE TYPE public.orden_prioridad AS ENUM ('alta','media','baja');
CREATE TABLE public.profiles(id uuid PRIMARY KEY,activo boolean NOT NULL DEFAULT true);
CREATE TABLE public.user_roles(id uuid DEFAULT gen_random_uuid(),user_id uuid,role public.app_role);
CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM user_roles ur JOIN profiles p ON p.id=ur.user_id WHERE ur.user_id=_user_id AND ur.role=_role AND p.activo);
$$;
CREATE FUNCTION public.has_permission(_user_id uuid,_module text,_action text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
CREATE TABLE public.clientes(id uuid PRIMARY KEY,nombre text NOT NULL,activo boolean NOT NULL DEFAULT true,dni text,telefono text,kommo_contact_id bigint);
CREATE TABLE public.consentimientos_promocionales(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),cliente_id uuid NOT NULL REFERENCES public.clientes(id),revision integer NOT NULL,
 estado text NOT NULL CHECK(estado IN('otorgado','revocado')),telefono text NOT NULL,canal text NOT NULL DEFAULT 'whatsapp',
 finalidad text NOT NULL DEFAULT 'promociones',origen text NOT NULL,evidencia text NOT NULL,texto_version text NOT NULL,
 ocurrido_at timestamptz NOT NULL,registrado_por uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(cliente_id,revision));
CREATE TABLE public.consentimiento_bajas_v5(
 mensaje_id text PRIMARY KEY,telefono text NOT NULL,kommo_contact_id bigint,resultado text NOT NULL DEFAULT 'procesando',
 revocados integer NOT NULL DEFAULT 0,recibido_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 evidencia text,registrado_por uuid,qa_revocadas integer NOT NULL DEFAULT 0,origen text NOT NULL DEFAULT 'KOMMO_BAJA');
CREATE TABLE public.app_internal_config(key text PRIMARY KEY,value text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.contratos(numero_contrato text PRIMARY KEY,cliente_id uuid NOT NULL REFERENCES public.clientes(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.alquileres(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),numero_contrato text NOT NULL REFERENCES public.contratos(numero_contrato),cliente_id uuid NOT NULL REFERENCES public.clientes(id),estado public.alquiler_estado NOT NULL DEFAULT 'devuelto',kommo_lead_id bigint);
CREATE TABLE public.kommo_envios(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),numero_contrato text,kommo_lead_id bigint);
CREATE TABLE public.piezas(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),disfraz_id uuid,estado_pieza public.pieza_estado,observaciones text);
CREATE TABLE public.movimientos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),disfraz_id uuid,tipo text,motivo text);
CREATE TABLE public.ordenes_lavanderia(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),disfraz_id uuid,estado text,prioridad public.orden_prioridad,comentarios_recepcion text);
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE ON SCHEMA public TO anon,authenticated;
CREATE FUNCTION public.t_assert(ok boolean,label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL %',label; END IF; RAISE NOTICE 'PASS %',label; END $$;
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-4000-8000-000000000001','v3-admin@example.invalid');
INSERT INTO public.profiles(id) VALUES ('00000000-0000-4000-8000-000000000001');
INSERT INTO public.user_roles(user_id,role) VALUES ('00000000-0000-4000-8000-000000000001','admin');
