\set ON_ERROR_STOP on
BEGIN;
INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000101','CONSENTIMIENTO QA');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE r jsonb; x record; BEGIN
 r:=public.registrar_consentimiento_qa('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000101','qa','qa','aceptado','v1','evidencia ficticia','qa');
 IF (r->>'secuencia')::int<>1 OR (r->>'duplicado')::boolean THEN RAISE EXCEPTION 'Aceptación incorrecta'; END IF;
 r:=public.registrar_consentimiento_qa('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000101','qa','qa','aceptado','v1','evidencia ficticia','qa');
 IF NOT (r->>'duplicado')::boolean OR (r->>'secuencia')::int<>1 THEN RAISE EXCEPTION 'Replay incorrecto'; END IF;
 BEGIN
  PERFORM public.registrar_consentimiento_qa('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000101','qa','qa','revocado','v1','evidencia ficticia','qa');
  RAISE EXCEPTION 'Cambio idempotente aceptado';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 r:=public.registrar_consentimiento_qa('00000000-0000-4000-8000-000000000103','00000000-0000-4000-8000-000000000101','qa','qa','revocado','v1','evidencia ficticia','qa');
 SELECT * INTO x FROM public.consultar_consentimiento_qa('00000000-0000-4000-8000-000000000101','qa','qa');
 IF x.secuencia<>2 OR x.estado<>'revocado' THEN RAISE EXCEPTION 'Revocación incorrecta'; END IF;
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000101','hard');
 IF r->>'code'<>'consent_restricted' THEN RAISE EXCEPTION 'Consentimiento nuevo no bloquea borrado'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000012',true);
DO $$ BEGIN
 BEGIN PERFORM public.consultar_consentimiento_qa('00000000-0000-4000-8000-000000000101','qa','qa'); RAISE EXCEPTION 'Lectura indebida'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.registrar_consentimiento_qa('00000000-0000-4000-8000-000000000104','00000000-0000-4000-8000-000000000101','qa','qa','aceptado','v1','qa','qa'); RAISE EXCEPTION 'Escritura indebida'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
