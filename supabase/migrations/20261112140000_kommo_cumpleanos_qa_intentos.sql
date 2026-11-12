-- QA only. Apply exclusively to an isolated project after approval.
CREATE TABLE public.kommo_cumpleanos_qa_intentos (
  id uuid PRIMARY KEY,
  kommo_lead_id bigint NOT NULL,
  jwt_fingerprint text NOT NULL UNIQUE,
  estado text NOT NULL CHECK (estado IN ('preparado','continuando','abierto','continuacion_rechazada','continuacion_incierta')),
  created_at timestamptz NOT NULL DEFAULT now(),
  continuado_at timestamptz,
  ultimo_error_codigo text
);
CREATE UNIQUE INDEX ux_kommo_cumpleanos_qa_un_intento_abierto
  ON public.kommo_cumpleanos_qa_intentos (kommo_lead_id)
  WHERE estado IN ('preparado','continuando','abierto','continuacion_incierta');
ALTER TABLE public.kommo_cumpleanos_qa_intentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kommo_cumpleanos_qa_intentos FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.kommo_cumpleanos_qa_intentos TO service_role;
