\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 BEGIN
  INSERT INTO public.cliente_consentimiento_comercial(id,cliente_id,estado,version,origen,registrado_por)
  VALUES ('00000000-0000-4000-8000-000000000082','00000000-0000-4000-8000-000000000081','aceptado','qa','qa','00000000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'Concurrent consent unexpectedly succeeded';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
ROLLBACK;
