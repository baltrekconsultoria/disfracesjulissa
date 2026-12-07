\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id,email,raw_user_meta_data)
VALUES ('00000000-0000-4000-8000-000000000002','qa-reader@example.invalid','{"nombre_completo":"LECTOR QA"}'::jsonb);
INSERT INTO public.clientes (id,nombre)
VALUES ('00000000-0000-4000-8000-000000000003','CLIENTE FICTICIO QA');
DO $$ BEGIN
  BEGIN
    INSERT INTO public.contratos (numero_contrato,cliente_id,cliente_nombre_snapshot)
    VALUES ('QA-FK','00000000-0000-4000-8000-000000000099','FICTICIO');
    RAISE EXCEPTION 'Expected FK violation';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'Unprivileged reader can see client PII';
  END IF;
  BEGIN
    PERFORM 1 FROM public.app_internal_config;
    IF FOUND THEN RAISE EXCEPTION 'Unprivileged reader can see internal config'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'Admin cannot read synthetic client';
  END IF;
END $$;
ROLLBACK;
