\set ON_ERROR_STOP on
SET application_name='qa_delete_a';
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
SELECT id FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000081' FOR UPDATE;
SELECT pg_sleep(3);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000081','hard');
 IF r->>'success'<>'true' THEN RAISE EXCEPTION 'Delete failed %',r; END IF;
END $$;
COMMIT;
