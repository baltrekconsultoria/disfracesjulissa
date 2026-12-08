\set ON_ERROR_STOP on
BEGIN; SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE r jsonb; x record; BEGIN
 r:=public.registrar_consentimiento_qa('00000000-0000-4000-8000-000000000113','00000000-0000-4000-8000-000000000111','qa','qa','revocado','v1','qa','qa');
 SELECT * INTO x FROM public.consultar_consentimiento_qa('00000000-0000-4000-8000-000000000111','qa','qa');
 IF (r->>'secuencia')::int<>2 OR x.estado<>'revocado' OR x.secuencia<>2 THEN RAISE EXCEPTION 'Orden concurrente incorrecto'; END IF;
END $$;
ROLLBACK;
