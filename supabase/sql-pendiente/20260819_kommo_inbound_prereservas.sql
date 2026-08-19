-- Fase 2 Kommo (INERTE — NO EJECUTADA).
-- Tablas aisladas para el flujo inbound Kommo -> Supabase.
-- No modifica tablas existentes, no crea triggers sobre tablas actuales,
-- y no toca datos productivos. Aplicar más adelante con la herramienta de migraciones.

CREATE TABLE public.kommo_eventos_inbound (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text NOT NULL UNIQUE,
  kommo_lead_id bigint NOT NULL,
  pipeline_id bigint,
  status_id bigint,
  old_status_id bigint,
  account_id bigint,
  last_modified bigint,
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente','procesando','procesado','ignorado','error')),
  intentos integer NOT NULL DEFAULT 0,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  ultimo_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  procesado_at timestamptz
);

CREATE INDEX idx_kommo_eventos_inbound_estado_created
  ON public.kommo_eventos_inbound (estado, created_at);

GRANT ALL ON public.kommo_eventos_inbound TO service_role;

ALTER TABLE public.kommo_eventos_inbound ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role gestiona eventos inbound"
  ON public.kommo_eventos_inbound FOR ALL TO service_role
  USING (true) WITH CHECK (true);

CREATE TRIGGER trg_kommo_eventos_inbound_updated_at
  BEFORE UPDATE ON public.kommo_eventos_inbound
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


CREATE TABLE public.kommo_prereservas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kommo_lead_id bigint NOT NULL UNIQUE,
  kommo_contact_id bigint,
  pipeline_id bigint,
  status_id bigint,
  nombre text,
  dni text,
  telefono text,
  direccion text,
  fecha_recoge timestamptz,
  fecha_devuelve timestamptz,
  sku_texto text,
  total numeric,
  a_cuenta numeric,
  medio_pago text,
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente','completa','requiere_revision','convertida','error')),
  faltantes text[] NOT NULL DEFAULT '{}',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  ultimo_error text,
  alquiler_numero_contrato text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_kommo_prereservas_estado_created
  ON public.kommo_prereservas (estado, created_at);

GRANT ALL ON public.kommo_prereservas TO service_role;

ALTER TABLE public.kommo_prereservas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role gestiona prereservas"
  ON public.kommo_prereservas FOR ALL TO service_role
  USING (true) WITH CHECK (true);

CREATE TRIGGER trg_kommo_prereservas_updated_at
  BEFORE UPDATE ON public.kommo_prereservas
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
