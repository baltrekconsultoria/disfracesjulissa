-- Esquema mínimo y sintético que imita lo necesario de producción (PostgreSQL aislado y efímero).
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
CREATE TYPE public.alquiler_estado AS ENUM ('reservado','activo','devuelto','vencido','observado','perdido','anulado');
CREATE TYPE public.orden_prioridad AS ENUM ('alta','media','baja');
CREATE TABLE public.staff (user_id uuid PRIMARY KEY, admin boolean NOT NULL DEFAULT false);
CREATE FUNCTION public.is_active_staff(u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE user_id=u) $$;
CREATE FUNCTION public.has_role(u uuid, r text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.staff WHERE user_id=u AND admin) $$;
CREATE TABLE public.clientes (id uuid PRIMARY KEY, nombre text NOT NULL, activo boolean NOT NULL DEFAULT true);
CREATE TABLE public.cliente_cumpleanos (cliente_id uuid PRIMARY KEY REFERENCES public.clientes(id), dia smallint, mes smallint);
CREATE TABLE public.categorias_test (cliente_id uuid PRIMARY KEY, categoria text);
CREATE FUNCTION public._clasificacion_comercial_base(p_fecha date, p_ids uuid[]) RETURNS TABLE(cliente_id uuid, categoria text)
  LANGUAGE sql STABLE AS $$ SELECT c.id, coalesce(t.categoria,'regular') FROM public.clientes c LEFT JOIN public.categorias_test t ON t.cliente_id=c.id WHERE c.id = ANY(p_ids) $$;
CREATE TABLE public.disfraces (id uuid PRIMARY KEY, sku text);
CREATE TABLE public.contratos (numero_contrato text PRIMARY KEY, cliente_id uuid NOT NULL REFERENCES public.clientes(id), created_at timestamptz NOT NULL DEFAULT now(), cliente_nombre_snapshot text);
CREATE SEQUENCE public.contrato_seq;
CREATE TABLE public.alquileres (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), numero_contrato text NOT NULL DEFAULT lpad(nextval('public.contrato_seq')::text, 6, '0'),
  disfraz_id uuid NOT NULL REFERENCES public.disfraces(id), cliente_id uuid NOT NULL REFERENCES public.clientes(id),
  estado public.alquiler_estado NOT NULL DEFAULT 'activo', user_id uuid NOT NULL DEFAULT auth.uid(), fecha_salida timestamptz NOT NULL DEFAULT now(),
  almacen_origen_id uuid, almacen_destino_id uuid, requiere_traslado boolean NOT NULL DEFAULT false, traslado_id uuid,
  fecha_recoge timestamptz, fecha_devuelve timestamptz, total numeric, a_cuenta numeric, garantia numeric, garantia_tipo text, garantia_doc text,
  garantia_titular_nombre text, garantia_titular_relacion text, garantia_titular_doc_tipo text, garantia_titular_doc_numero text,
  medio_pago text, sede_recojo text, detalles text, notas text, kommo_lead_id bigint);
-- Imita fn_asegurar_contrato_identidad + fn_validate_alquiler_disponible.
CREATE FUNCTION public.t_alq() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.alquileres WHERE disfraz_id=NEW.disfraz_id AND estado IN ('reservado','activo')) THEN RAISE EXCEPTION 'Disfraz no disponible'; END IF;
  INSERT INTO public.contratos VALUES (NEW.numero_contrato, NEW.cliente_id) ON CONFLICT DO NOTHING; RETURN NEW; END $$;
CREATE TRIGGER t_alq BEFORE INSERT ON public.alquileres FOR EACH ROW EXECUTE FUNCTION public.t_alq();
ALTER TABLE public.alquileres ADD FOREIGN KEY (numero_contrato) REFERENCES public.contratos(numero_contrato) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE public.alquiler_pagos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), numero_contrato text NOT NULL REFERENCES public.contratos(numero_contrato), monto numeric NOT NULL, medio_pago text, nota text, registrado_por uuid, anulado_at timestamptz);
CREATE TABLE public.traslados (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), disfraz_id uuid, alquiler_id uuid, almacen_origen_id uuid, almacen_destino_id uuid, fecha_limite timestamptz, prioridad public.orden_prioridad, motivo text, solicitado_por uuid);
CREATE TABLE public.movimientos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), disfraz_id uuid, tipo text, motivo text, user_id uuid NOT NULL);
CREATE TABLE public.kommo_envios (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), numero_contrato text, cliente_id uuid, estado text NOT NULL DEFAULT 'enviado_kommo');
CREATE TABLE public.cumpleanos_solicitudes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cliente_id uuid REFERENCES public.clientes(id));
CREATE TABLE public.cliente_clasificacion_marcas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cliente_id uuid REFERENCES public.clientes(id));
CREATE TABLE public.kommo_devolucion_outbox (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), numero_contrato text, estado text);
CREATE TABLE public.kommo_prereservas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cliente_id uuid REFERENCES public.clientes(id));
CREATE TABLE public.contrato_correcciones (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), numero_contrato text);
