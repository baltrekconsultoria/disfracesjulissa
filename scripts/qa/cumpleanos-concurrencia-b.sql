\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.guardar_cumpleanos_revision('00000000-0000-4000-8000-000000000061',3,1,1);
 IF (r->>'ok')::boolean THEN RAISE EXCEPTION 'Concurrent stale writer succeeded'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.cliente_cumpleanos WHERE cliente_id='00000000-0000-4000-8000-000000000061' AND dia=2 AND revision=2) THEN RAISE EXCEPTION 'Unexpected final state'; END IF;
END $$;
ROLLBACK;
