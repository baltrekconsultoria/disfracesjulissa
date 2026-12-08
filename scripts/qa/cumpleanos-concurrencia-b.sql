\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE n integer; BEGIN
 UPDATE public.cliente_cumpleanos SET dia=3,actualizado_por=auth.uid() WHERE cliente_id='00000000-0000-4000-8000-000000000061' AND revision=1;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>0 THEN RAISE EXCEPTION 'Concurrent stale writer succeeded'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.cliente_cumpleanos WHERE cliente_id='00000000-0000-4000-8000-000000000061' AND dia=2 AND revision=2) THEN RAISE EXCEPTION 'Unexpected final state'; END IF;
END $$;
ROLLBACK;
