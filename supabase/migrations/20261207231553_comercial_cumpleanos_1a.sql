-- 1A: separately protected birthday data, without birth year.
CREATE TABLE public.cliente_cumpleanos (
  cliente_id uuid PRIMARY KEY REFERENCES public.clientes(id) ON DELETE CASCADE,
  dia smallint NOT NULL,
  mes smallint NOT NULL,
  actualizado_at timestamptz NOT NULL DEFAULT now(),
  actualizado_por uuid NOT NULL REFERENCES auth.users(id),
  CONSTRAINT cliente_cumpleanos_fecha_check CHECK (
    mes BETWEEN 1 AND 12 AND dia BETWEEN 1 AND
    CASE mes WHEN 2 THEN 29 WHEN 4 THEN 30 WHEN 6 THEN 30 WHEN 9 THEN 30 WHEN 11 THEN 30 ELSE 31 END
  )
);
ALTER TABLE public.cliente_cumpleanos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cliente_cumpleanos FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.cliente_cumpleanos TO authenticated;
CREATE POLICY cumpleanos_admin_select ON public.cliente_cumpleanos FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY cumpleanos_admin_insert ON public.cliente_cumpleanos FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role) AND actualizado_por = auth.uid());
CREATE POLICY cumpleanos_admin_update ON public.cliente_cumpleanos FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role) AND actualizado_por = auth.uid());
CREATE FUNCTION public.fijar_actualizacion_cumpleanos() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.actualizado_at := now(); RETURN NEW; END $$;
CREATE TRIGGER fijar_actualizacion_cumpleanos BEFORE INSERT OR UPDATE ON public.cliente_cumpleanos
  FOR EACH ROW EXECUTE FUNCTION public.fijar_actualizacion_cumpleanos();

-- Independent audit events: no UPDATE/DELETE grants for application users.
CREATE TABLE public.cliente_consentimiento_comercial (
  id uuid PRIMARY KEY,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
  estado text NOT NULL CHECK (estado IN ('aceptado','revocado')),
  version text NOT NULL CHECK (length(btrim(version)) BETWEEN 1 AND 80),
  origen text NOT NULL CHECK (length(btrim(origen)) BETWEEN 1 AND 80),
  registrado_at timestamptz NOT NULL DEFAULT now(),
  registrado_por uuid NOT NULL REFERENCES auth.users(id)
);
CREATE INDEX cliente_consentimiento_comercial_cliente_fecha ON public.cliente_consentimiento_comercial (cliente_id, registrado_at DESC, id DESC);
ALTER TABLE public.cliente_consentimiento_comercial ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cliente_consentimiento_comercial FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.cliente_consentimiento_comercial TO authenticated;
CREATE POLICY consentimiento_admin_select ON public.cliente_consentimiento_comercial FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY consentimiento_admin_insert ON public.cliente_consentimiento_comercial FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role) AND registrado_por = auth.uid());
CREATE FUNCTION public.fijar_registro_consentimiento() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.registrado_at := clock_timestamp(); RETURN NEW; END $$;
CREATE TRIGGER fijar_registro_consentimiento BEFORE INSERT ON public.cliente_consentimiento_comercial
  FOR EACH ROW EXECUTE FUNCTION public.fijar_registro_consentimiento();
