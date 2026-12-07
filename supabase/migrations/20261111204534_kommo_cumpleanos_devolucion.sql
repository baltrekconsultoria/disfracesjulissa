-- Cumpleaños capturado por Salesbot después de una devolución.
-- No se almacena ni infiere el año de nacimiento.
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS cumpleanos_dia smallint,
  ADD COLUMN IF NOT EXISTS cumpleanos_mes smallint,
  ADD COLUMN IF NOT EXISTS cumpleanos_actualizado_at timestamptz;

ALTER TABLE public.clientes
  DROP CONSTRAINT IF EXISTS clientes_cumpleanos_dia_mes_check;
ALTER TABLE public.clientes
  ADD CONSTRAINT clientes_cumpleanos_dia_mes_check
  CHECK (
    (cumpleanos_dia IS NULL AND cumpleanos_mes IS NULL)
    OR (
      cumpleanos_mes BETWEEN 1 AND 12
      AND cumpleanos_dia BETWEEN 1 AND CASE cumpleanos_mes
        WHEN 2 THEN 29
        WHEN 4 THEN 30
        WHEN 6 THEN 30
        WHEN 9 THEN 30
        WHEN 11 THEN 30
        ELSE 31
      END
    )
  );

-- Registro de evidencia promocional independiente de acepta_datos_personales
-- (consentimiento contractual/general). Es append-only y sólo el backend puede escribirlo.
CREATE TABLE IF NOT EXISTS public.cliente_consentimientos_promocionales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  estado text NOT NULL CHECK (estado IN ('aceptado', 'baja')),
  aceptado_at timestamptz NOT NULL DEFAULT now(),
  origen text NOT NULL,
  version text NOT NULL,
  kommo_lead_id bigint,
  kommo_contact_id bigint,
  mensaje_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mensaje_id)
);

CREATE INDEX IF NOT EXISTS ix_cliente_consentimientos_promocionales_cliente_fecha
  ON public.cliente_consentimientos_promocionales (cliente_id, aceptado_at DESC);

ALTER TABLE public.cliente_consentimientos_promocionales ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cliente_consentimientos_promocionales FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.cliente_consentimientos_promocionales TO service_role;

-- Bandeja idempotente: nunca guarda el texto original de WhatsApp; sólo el resultado
-- normalizado y metadatos mínimos para permitir reintentos seguros.
CREATE TABLE IF NOT EXISTS public.kommo_cumpleanos_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id text NOT NULL UNIQUE,
  kommo_lead_id bigint NOT NULL,
  kommo_contact_id bigint NOT NULL,
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL,
  tipo_respuesta text NOT NULL CHECK (tipo_respuesta IN ('fecha', 'rechazo', 'baja_marketing')),
  fecha_normalizada text,
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'procesando', 'guardado', 'fecha_invalida', 'rechazado', 'baja_marketing', 'reconciliacion_pendiente', 'error')),
  claim_owner uuid,
  claim_token uuid,
  claim_generation integer NOT NULL DEFAULT 0,
  claim_phase text NOT NULL DEFAULT 'ninguna' CHECK (claim_phase IN ('ninguna', 'validado', 'remote_attempted', 'remote_confirmed', 'local_confirmed')),
  claim_expires_at timestamptz,
  kommo_actualizado_at timestamptz,
  lovable_actualizado_at timestamptz,
  ultimo_error_codigo text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (tipo_respuesta = 'fecha' AND fecha_normalizada IS NOT NULL)
    OR (tipo_respuesta <> 'fecha' AND fecha_normalizada IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS ix_kommo_cumpleanos_eventos_lead_contacto
  ON public.kommo_cumpleanos_eventos (kommo_lead_id, kommo_contact_id, created_at DESC);

-- JWT fingerprint is not a credential (SHA-256 digest only).  It fences an
-- identical signed request without retaining the JWT or the return capability.
ALTER TABLE public.kommo_cumpleanos_eventos
  ADD COLUMN IF NOT EXISTS jwt_fingerprint text,
  ADD COLUMN IF NOT EXISTS continuacion_estado text NOT NULL DEFAULT 'pendiente'
    CHECK (continuacion_estado IN ('pendiente', 'continued', 'rejected', 'unknown')),
  ADD COLUMN IF NOT EXISTS continuado_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS ux_kommo_cumpleanos_eventos_jwt_fingerprint
  ON public.kommo_cumpleanos_eventos (jwt_fingerprint) WHERE jwt_fingerprint IS NOT NULL;

ALTER TABLE public.kommo_cumpleanos_eventos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kommo_cumpleanos_eventos FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.kommo_cumpleanos_eventos TO service_role;

DROP TRIGGER IF EXISTS trg_kommo_cumpleanos_eventos_updated_at ON public.kommo_cumpleanos_eventos;
CREATE TRIGGER trg_kommo_cumpleanos_eventos_updated_at
  BEFORE UPDATE ON public.kommo_cumpleanos_eventos
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Fencing lease for retries. A remote-attempted lease is never replayed: it is
-- handed to reconciliation, which may read Kommo and complete local effects but
-- cannot issue a second remote mutation.
CREATE OR REPLACE FUNCTION public.claim_kommo_cumpleanos_evento(p_message_id text, p_owner uuid, p_now timestamptz DEFAULT now())
RETURNS TABLE(id uuid, accion text, claim_token uuid, claim_generation integer, claim_phase text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.kommo_cumpleanos_eventos%ROWTYPE; v_token uuid := gen_random_uuid();
BEGIN
  SELECT * INTO v FROM public.kommo_cumpleanos_eventos WHERE message_id = p_message_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF v.estado IN ('guardado', 'rechazado', 'baja_marketing', 'fecha_invalida') THEN
    RETURN QUERY SELECT v.id, 'duplicate'::text, NULL::uuid, v.claim_generation, v.claim_phase; RETURN;
  END IF;
  IF v.estado = 'procesando' AND (v.claim_expires_at IS NULL OR v.claim_expires_at >= p_now) THEN
    RETURN QUERY SELECT v.id, 'busy'::text, NULL::uuid, v.claim_generation, v.claim_phase; RETURN;
  END IF;
  UPDATE public.kommo_cumpleanos_eventos SET estado='procesando', claim_owner=p_owner, claim_token=v_token,
    claim_generation=v.claim_generation+1, claim_expires_at=p_now + interval '2 minutes' WHERE id=v.id;
  RETURN QUERY SELECT v.id, CASE WHEN v.claim_phase = 'remote_attempted' THEN 'reconcile' ELSE 'process' END,
    v_token, v.claim_generation+1, v.claim_phase;
END $$;
REVOKE ALL ON FUNCTION public.claim_kommo_cumpleanos_evento(text,uuid,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_kommo_cumpleanos_evento(text,uuid,timestamptz) TO service_role;
