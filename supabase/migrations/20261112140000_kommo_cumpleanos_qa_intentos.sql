-- QA only. Apply exclusively to an isolated project after approval.
CREATE TABLE public.kommo_cumpleanos_qa_intentos (
  id uuid PRIMARY KEY,
  kommo_lead_id bigint NOT NULL,
  jwt_fingerprint text NOT NULL UNIQUE,
  estado text NOT NULL CHECK (estado IN ('preparado','continuando','abierto','continuacion_rechazada','continuacion_incierta','cerrado')),
  created_at timestamptz NOT NULL DEFAULT now(),
  continuado_at timestamptz,
  ultimo_error_codigo text,
  cerrado_at timestamptz,
  cerrado_por text,
  motivo_cierre text,
  CHECK (
    (estado = 'cerrado' AND cerrado_at IS NOT NULL AND cerrado_por IS NOT NULL AND motivo_cierre IS NOT NULL)
    OR (estado <> 'cerrado' AND cerrado_at IS NULL AND cerrado_por IS NULL AND motivo_cierre IS NULL)
  ),
  CHECK (cerrado_por IS NULL OR (length(cerrado_por) BETWEEN 3 AND 128 AND cerrado_por = btrim(cerrado_por))),
  CHECK (motivo_cierre IS NULL OR (length(motivo_cierre) BETWEEN 3 AND 512 AND motivo_cierre = btrim(motivo_cierre)))
);
CREATE UNIQUE INDEX ux_kommo_cumpleanos_qa_un_intento_abierto
  ON public.kommo_cumpleanos_qa_intentos (kommo_lead_id)
  WHERE estado IN ('preparado','continuando','abierto','continuacion_incierta');

-- Append-only evidence.  Only the controlled SECURITY DEFINER RPC below may
-- create the QA closure transition.
CREATE TABLE public.kommo_cumpleanos_qa_intento_transiciones (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  intento_id uuid NOT NULL REFERENCES public.kommo_cumpleanos_qa_intentos(id) ON DELETE RESTRICT,
  kommo_lead_id bigint NOT NULL,
  estado_anterior text NOT NULL CHECK (estado_anterior = 'abierto'),
  estado_nuevo text NOT NULL CHECK (estado_nuevo = 'cerrado'),
  cerrado_por text NOT NULL,
  motivo_cierre text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (intento_id, estado_anterior, estado_nuevo)
);

-- Even service_role must not rewrite or remove closure evidence after insert.
CREATE OR REPLACE FUNCTION public.proteger_kommo_cumpleanos_qa_transiciones()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QA_ATTEMPT_AUDIT_APPEND_ONLY';
END;
$$;
CREATE TRIGGER trg_kommo_cumpleanos_qa_transiciones_append_only
  BEFORE UPDATE OR DELETE ON public.kommo_cumpleanos_qa_intento_transiciones
  FOR EACH ROW EXECUTE FUNCTION public.proteger_kommo_cumpleanos_qa_transiciones();

-- This is the only permitted way to release an open QA attempt for a second
-- run.  FOR UPDATE + the state predicate make the update and audit insert one
-- transaction; an identical repeated request is a no-op with outcome=already_closed.
CREATE OR REPLACE FUNCTION public.cerrar_kommo_cumpleanos_qa_intento(
  p_intento_id uuid,
  p_kommo_lead_id bigint,
  p_cerrado_por text,
  p_motivo_cierre text
)
RETURNS TABLE(outcome text, intento_id uuid, estado text, cerrado_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_intento public.kommo_cumpleanos_qa_intentos%ROWTYPE;
  v_actor text := btrim(p_cerrado_por);
  v_motivo text := btrim(p_motivo_cierre);
BEGIN
  IF p_intento_id IS NULL OR p_kommo_lead_id IS NULL OR p_kommo_lead_id <= 0
    OR v_actor IS NULL OR length(v_actor) NOT BETWEEN 3 AND 128
    OR v_motivo IS NULL OR length(v_motivo) NOT BETWEEN 3 AND 512 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QA_CLOSE_INVALID_PARAMETERS';
  END IF;

  SELECT * INTO v_intento
  FROM public.kommo_cumpleanos_qa_intentos
  WHERE id = p_intento_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QA_ATTEMPT_NOT_FOUND';
  END IF;
  IF v_intento.kommo_lead_id <> p_kommo_lead_id THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QA_ATTEMPT_LEAD_MISMATCH';
  END IF;

  IF v_intento.estado = 'cerrado' THEN
    IF v_intento.cerrado_por = v_actor AND v_intento.motivo_cierre = v_motivo THEN
      RETURN QUERY SELECT 'already_closed'::text, v_intento.id, v_intento.estado, v_intento.cerrado_at;
      RETURN;
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QA_CLOSE_CONTRADICTORY_PARAMETERS';
  END IF;
  IF v_intento.estado = 'continuacion_incierta' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QA_ATTEMPT_RECONCILIATION_REQUIRED';
  END IF;
  IF v_intento.estado <> 'abierto' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QA_ATTEMPT_STATE_INCOMPATIBLE';
  END IF;

  UPDATE public.kommo_cumpleanos_qa_intentos AS intento
  SET estado = 'cerrado', cerrado_at = now(), cerrado_por = v_actor, motivo_cierre = v_motivo
  WHERE intento.id = v_intento.id AND intento.kommo_lead_id = p_kommo_lead_id AND intento.estado = 'abierto'
  RETURNING * INTO v_intento;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'QA_ATTEMPT_CLOSE_RACE';
  END IF;

  INSERT INTO public.kommo_cumpleanos_qa_intento_transiciones
    (intento_id, kommo_lead_id, estado_anterior, estado_nuevo, cerrado_por, motivo_cierre)
  VALUES (v_intento.id, v_intento.kommo_lead_id, 'abierto', 'cerrado', v_actor, v_motivo);
  RETURN QUERY SELECT 'closed'::text, v_intento.id, v_intento.estado, v_intento.cerrado_at;
END;
$$;

-- SECURITY DEFINER functions must not resolve built-ins from a schema writable
-- by an untrusted role. Migrations still run as the database owner.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

ALTER TABLE public.kommo_cumpleanos_qa_intentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kommo_cumpleanos_qa_intentos FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.kommo_cumpleanos_qa_intentos TO service_role;
ALTER TABLE public.kommo_cumpleanos_qa_intento_transiciones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kommo_cumpleanos_qa_intento_transiciones FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.kommo_cumpleanos_qa_intento_transiciones TO service_role;
REVOKE ALL ON SEQUENCE public.kommo_cumpleanos_qa_intento_transiciones_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.kommo_cumpleanos_qa_intento_transiciones_id_seq TO service_role;
REVOKE ALL ON FUNCTION public.cerrar_kommo_cumpleanos_qa_intento(uuid, bigint, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cerrar_kommo_cumpleanos_qa_intento(uuid, bigint, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.proteger_kommo_cumpleanos_qa_transiciones() FROM PUBLIC, anon, authenticated;
