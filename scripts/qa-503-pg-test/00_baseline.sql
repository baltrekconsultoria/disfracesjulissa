-- Reduced pre-commercial schema only. Classification and QA functions are loaded byte-exact from migrations.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
CREATE TYPE public.app_role AS ENUM ('admin','usuario');
CREATE TABLE public.profiles(id uuid PRIMARY KEY,activo boolean NOT NULL);
CREATE TABLE public.user_roles(id uuid DEFAULT gen_random_uuid(),user_id uuid,role public.app_role);
CREATE TABLE public.clientes(id uuid PRIMARY KEY,nombre text NOT NULL,activo boolean,dni text,telefono text,kommo_contact_id bigint);
CREATE TYPE public.alquiler_estado AS ENUM ('reservado','activo','devuelto','vencido','observado','perdido','anulado');
CREATE TABLE public.contratos(numero_contrato text PRIMARY KEY,cliente_id uuid,created_at timestamptz);
CREATE TABLE public.alquileres(numero_contrato text,cliente_id uuid,estado public.alquiler_estado,total numeric);
CREATE TABLE public.alquiler_pagos(numero_contrato text,monto numeric,anulado_at timestamptz,created_at timestamptz);
CREATE TABLE public.app_internal_config(key text PRIMARY KEY,value text NOT NULL,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
CREATE FUNCTION public.t_assert(ok boolean,label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL %',label; END IF; RAISE NOTICE 'PASS %',label; END $$;
CREATE FUNCTION public.t_reject(sql text,label text,expected text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$ BEGIN BEGIN EXECUTE sql; EXCEPTION WHEN OTHERS THEN IF expected IS NOT NULL AND position(expected IN SQLERRM)=0 THEN RAISE EXCEPTION 'FAIL % unexpected rejection: %',label,SQLERRM; END IF; RAISE NOTICE 'PASS % (%)',label,SQLERRM; RETURN; END; RAISE EXCEPTION 'FAIL %: not rejected',label; END $$;
INSERT INTO profiles VALUES('00000000-0000-0000-0000-000000000001',true),('00000000-0000-0000-0000-000000000002',true),('00000000-0000-0000-0000-000000000003',false);
INSERT INTO user_roles(user_id,role) VALUES('00000000-0000-0000-0000-000000000001','admin'),('00000000-0000-0000-0000-000000000002','usuario'),('00000000-0000-0000-0000-000000000003','admin');
