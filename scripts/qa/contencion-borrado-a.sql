\set ON_ERROR_STOP on
SET application_name='qa_contencion_delete';
\timing on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000121','hard');
 IF r->>'success'<>'true' THEN RAISE EXCEPTION 'Borrado QA falló: %',r; END IF;
END $$;
SELECT pg_sleep(5);
COMMIT;
