\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000123','hard');
 IF r->>'success'<>'true' THEN RAISE EXCEPTION 'No se reprodujo el escenario: %',r; END IF;
END $$;
COMMIT;
