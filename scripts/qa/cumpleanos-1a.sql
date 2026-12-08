\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id,email,raw_user_meta_data)
VALUES ('00000000-0000-4000-8000-000000000012','qa-birthday-reader@example.invalid','{"nombre_completo":"QA"}'::jsonb);
INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000013','CLIENTE QA');
INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000017','OTRO CLIENTE QA');
DO $$ BEGIN
  BEGIN
    INSERT INTO public.cliente_cumpleanos VALUES ('00000000-0000-4000-8000-000000000013',NULL,2,now(),'00000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'NULL day accepted';
  EXCEPTION WHEN not_null_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.cliente_cumpleanos VALUES ('00000000-0000-4000-8000-000000000013',1,NULL,now(),'00000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'NULL month accepted';
  EXCEPTION WHEN not_null_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.cliente_cumpleanos VALUES ('00000000-0000-4000-8000-000000000013',31,4,now(),'00000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'Invalid date accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.cliente_cumpleanos VALUES ('00000000-0000-4000-8000-000000000099',1,1,now(),'00000000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'Missing client accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  IF has_table_privilege('anon','public.cliente_cumpleanos','SELECT') OR has_table_privilege('anon','public.cliente_consentimiento_comercial','SELECT') THEN
    RAISE EXCEPTION 'Anonymous access granted';
  END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000012',true);
DO $$ BEGIN
  BEGIN
    INSERT INTO public.cliente_cumpleanos(cliente_id,dia,mes,actualizado_por) VALUES ('00000000-0000-4000-8000-000000000013',29,2,'00000000-0000-4000-8000-000000000012');
    RAISE EXCEPTION 'Unauthorized insert accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.cliente_consentimiento_comercial(id,cliente_id,estado,version,origen,registrado_por)
    VALUES ('00000000-0000-4000-8000-000000000016','00000000-0000-4000-8000-000000000013','aceptado','qa','qa','00000000-0000-4000-8000-000000000012');
    RAISE EXCEPTION 'Unauthorized consent insert accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF EXISTS (SELECT 1 FROM public.cliente_consentimiento_comercial) THEN RAISE EXCEPTION 'Unauthorized consent read'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
INSERT INTO public.cliente_cumpleanos(cliente_id,dia,mes,actualizado_por)
VALUES ('00000000-0000-4000-8000-000000000013',29,2,'00000000-0000-4000-8000-000000000001')
ON CONFLICT (cliente_id) DO UPDATE SET dia=excluded.dia,mes=excluded.mes,actualizado_por=excluded.actualizado_por;
INSERT INTO public.cliente_cumpleanos(cliente_id,dia,mes,actualizado_por)
VALUES ('00000000-0000-4000-8000-000000000013',29,2,'00000000-0000-4000-8000-000000000001')
ON CONFLICT (cliente_id) DO UPDATE SET dia=excluded.dia,mes=excluded.mes,actualizado_por=excluded.actualizado_por;
INSERT INTO public.cliente_consentimiento_comercial(id,cliente_id,estado,version,origen,registrado_por) VALUES
('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000013','aceptado','qa-v1','manual-qa','00000000-0000-4000-8000-000000000001'),
('00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000013','revocado','qa-v1','manual-qa','00000000-0000-4000-8000-000000000001');
DO $$ BEGIN
 BEGIN
  UPDATE public.cliente_cumpleanos SET cliente_id='00000000-0000-4000-8000-000000000017' WHERE cliente_id='00000000-0000-4000-8000-000000000013';
  RAISE EXCEPTION 'IDENTIDAD_REASIGNADA: vulnerabilidad reproducida';
 EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END;
END $$;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.cliente_cumpleanos WHERE cliente_id='00000000-0000-4000-8000-000000000013' AND dia=29 AND mes=2) <> 1 THEN RAISE EXCEPTION 'Repeat update failed'; END IF;
 DECLARE v integer; n integer; BEGIN
  SELECT revision INTO v FROM public.cliente_cumpleanos WHERE cliente_id='00000000-0000-4000-8000-000000000013';
  UPDATE public.cliente_cumpleanos SET dia=28,actualizado_por=auth.uid() WHERE cliente_id='00000000-0000-4000-8000-000000000013' AND revision=v;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'First writer failed'; END IF;
  UPDATE public.cliente_cumpleanos SET dia=27,actualizado_por=auth.uid() WHERE cliente_id='00000000-0000-4000-8000-000000000013' AND revision=v;
  GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'Stale writer overwrote'; END IF;
 END;
 IF (SELECT count(*) FROM public.cliente_consentimiento_comercial WHERE cliente_id='00000000-0000-4000-8000-000000000013') <> 2 THEN RAISE EXCEPTION 'Consent audit failed'; END IF;
 BEGIN
   INSERT INTO public.cliente_consentimiento_comercial(id,cliente_id,estado,version,origen,registrado_por)
   VALUES ('00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000013','revocado','qa-v1','manual-qa','00000000-0000-4000-8000-000000000001');
   RAISE EXCEPTION 'Duplicate event accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
   DELETE FROM public.cliente_consentimiento_comercial WHERE id='00000000-0000-4000-8000-000000000015';
   RAISE EXCEPTION 'Consent delete accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000012',true);
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.cliente_cumpleanos WHERE cliente_id='00000000-0000-4000-8000-000000000013') THEN RAISE EXCEPTION 'Unauthorized birthday read'; END IF;
 IF EXISTS (SELECT 1 FROM public.cliente_consentimiento_comercial WHERE cliente_id='00000000-0000-4000-8000-000000000013') THEN RAISE EXCEPTION 'Unauthorized consent read'; END IF;
END $$;
ROLLBACK;
