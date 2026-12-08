\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000084','hard');
 IF r->>'code'<>'active_rentals' THEN RAISE EXCEPTION 'Rental race bypassed: %',r; END IF;
END $$;
ROLLBACK;
