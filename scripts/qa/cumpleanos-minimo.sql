\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ('00000000-0000-4000-8000-000000000012','qa-reader@example.invalid','{"nombre_completo":"QA"}');
INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000013','QA MINIMO');
DO $$ BEGIN
 IF to_regclass('public.cliente_consentimiento_comercial') IS NOT NULL OR to_regprocedure('public.admin_gestionar_cliente(uuid,text)') IS NOT NULL THEN RAISE EXCEPTION 'Objeto excluido presente'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.cliente_cumpleanos'::regclass AND contype='f' AND confrelid='public.clientes'::regclass AND confdeltype='c') THEN RAISE EXCEPTION 'Falta cascade'; END IF;
 IF has_table_privilege('anon','public.cliente_cumpleanos','SELECT') OR has_table_privilege('authenticated','public.cliente_cumpleanos','INSERT') OR has_table_privilege('authenticated','public.cliente_cumpleanos','UPDATE') THEN RAISE EXCEPTION 'Permisos excesivos'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000012',true);
DO $$ BEGIN
 BEGIN PERFORM public.guardar_cumpleanos_revision('00000000-0000-4000-8000-000000000013',29,2,NULL); RAISE EXCEPTION 'Acceso indebido'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.cliente_cumpleanos) THEN RAISE EXCEPTION 'Lectura indebida'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE r jsonb; BEGIN
 BEGIN PERFORM public.guardar_cumpleanos_revision('00000000-0000-4000-8000-000000000013',31,4,NULL); RAISE EXCEPTION 'Fecha inválida aceptada'; EXCEPTION WHEN check_violation THEN NULL; END;
 r:=public.guardar_cumpleanos_revision('00000000-0000-4000-8000-000000000013',29,2,NULL); IF r->>'ok'<>'true' THEN RAISE EXCEPTION 'Alta falló'; END IF;
 r:=public.guardar_cumpleanos_revision('00000000-0000-4000-8000-000000000013',28,2,1); IF r->>'ok'<>'true' THEN RAISE EXCEPTION 'Actualización falló'; END IF;
 r:=public.guardar_cumpleanos_revision('00000000-0000-4000-8000-000000000013',27,2,1); IF r->>'code'<>'conflict' THEN RAISE EXCEPTION 'Revisión obsoleta aceptada'; END IF;
 BEGIN UPDATE public.cliente_cumpleanos SET dia=1; RAISE EXCEPTION 'Escritura directa aceptada'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
