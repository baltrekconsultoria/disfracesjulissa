-- QA-only review artifact. Outside the shared migration chain, with no armed row.
BEGIN;

CREATE SCHEMA kommo_qa_auth;
REVOKE ALL ON SCHEMA kommo_qa_auth FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA kommo_qa_auth TO service_role;

CREATE TABLE kommo_qa_auth.probe (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  bot_id integer NOT NULL CHECK (bot_id > 0 AND bot_id <> 97050),
  lead_id bigint NOT NULL DEFAULT 65255419 CHECK (lead_id = 65255419),
  armed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'armed',
  execution_id uuid,
  claimed_at timestamptz,
  finished_at timestamptz,
  callback_http_status smallint,
  CHECK (expires_at > armed_at AND expires_at <= armed_at + interval '10 minutes'),
  CHECK ((state = 'armed' AND execution_id IS NULL AND claimed_at IS NULL AND finished_at IS NULL)
    OR (state = 'claimed' AND execution_id IS NOT NULL AND claimed_at IS NOT NULL AND finished_at IS NULL)
    OR (state IN ('callback_accepted', 'callback_rejected', 'callback_unknown')
      AND execution_id IS NOT NULL AND claimed_at IS NOT NULL AND finished_at IS NOT NULL)),
  CHECK (claimed_at IS NULL OR (claimed_at >= armed_at AND claimed_at < expires_at)),
  CHECK (finished_at IS NULL OR finished_at >= claimed_at),
  CHECK (
    (state IN ('armed', 'claimed') AND callback_http_status IS NULL)
    OR (state = 'callback_accepted' AND callback_http_status IS NOT DISTINCT FROM 202)
    OR (state = 'callback_rejected' AND callback_http_status IS NOT NULL
      AND callback_http_status BETWEEN 400 AND 499 AND callback_http_status NOT IN (408, 429))
    OR (state = 'callback_unknown' AND (callback_http_status IS NULL OR (
      callback_http_status BETWEEN 100 AND 599 AND callback_http_status <> 202
      AND (callback_http_status NOT BETWEEN 400 AND 499 OR callback_http_status IN (408, 429)))))
  )
);

ALTER TABLE kommo_qa_auth.probe ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON kommo_qa_auth.probe FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (singleton, bot_id, armed_at, expires_at, state, execution_id)
  ON kommo_qa_auth.probe TO service_role;
GRANT UPDATE (state, execution_id, claimed_at, finished_at, callback_http_status)
  ON kommo_qa_auth.probe TO service_role;

-- Enforce one-way transitions even for direct SQL with the service role.
CREATE FUNCTION kommo_qa_auth.guard_probe_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.clock_timestamp();
BEGIN
  IF OLD.state = 'armed' AND NEW.state = 'claimed'
    AND OLD.armed_at <= v_now AND v_now < OLD.expires_at THEN
    NEW.claimed_at := v_now;
    RETURN NEW;
  END IF;

  IF OLD.state = 'claimed'
    AND NEW.state IN ('callback_accepted', 'callback_rejected', 'callback_unknown')
    AND NEW.execution_id = OLD.execution_id AND NEW.claimed_at = OLD.claimed_at THEN
    NEW.finished_at := v_now;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Invalid diagnostic probe transition';
END;
$$;

CREATE TRIGGER guard_probe_transition BEFORE UPDATE ON kommo_qa_auth.probe
  FOR EACH ROW EXECUTE FUNCTION kommo_qa_auth.guard_probe_transition();
REVOKE ALL ON FUNCTION kommo_qa_auth.guard_probe_transition() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.claim_kommo_qa_auth_probe(p_bot_id integer, p_execution_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
SET lock_timeout = '500ms'
AS $$
DECLARE
  v_now timestamptz;
BEGIN
  PERFORM 1 FROM kommo_qa_auth.probe
  WHERE singleton AND state = 'armed' AND bot_id = p_bot_id AND p_execution_id IS NOT NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- The authorization window can close while the row lock is being acquired.
  v_now := pg_catalog.clock_timestamp();
  UPDATE kommo_qa_auth.probe
    SET state = 'claimed', execution_id = p_execution_id, claimed_at = v_now
  WHERE singleton AND armed_at <= v_now AND expires_at > v_now;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.finish_kommo_qa_auth_probe(p_execution_id uuid, p_state text, p_http_status smallint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
SET lock_timeout = '500ms'
AS $$
BEGIN
  UPDATE kommo_qa_auth.probe
    SET state = p_state, callback_http_status = p_http_status, finished_at = pg_catalog.clock_timestamp()
  WHERE singleton AND state = 'claimed' AND execution_id = p_execution_id
    AND p_state IN ('callback_accepted', 'callback_rejected', 'callback_unknown');
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_kommo_qa_auth_probe(integer, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_kommo_qa_auth_probe(integer, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.finish_kommo_qa_auth_probe(uuid, text, smallint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finish_kommo_qa_auth_probe(uuid, text, smallint) TO service_role;

COMMIT;
