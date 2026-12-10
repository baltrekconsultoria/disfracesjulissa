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
