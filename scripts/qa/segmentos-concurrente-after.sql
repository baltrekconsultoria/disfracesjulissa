\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE x record; BEGIN
 SELECT * INTO x FROM public.metricas_comerciales_2a('00000000-0000-4000-8000-000000000091',(now() AT TIME ZONE 'America/Lima')::date);
 IF x.importe_pagado::numeric<>0.10 OR x.importe_contractual::numeric<>0.10 THEN RAISE EXCEPTION 'Pago confirmado o precisión incorrecta'; END IF;
END $$;
ROLLBACK;
