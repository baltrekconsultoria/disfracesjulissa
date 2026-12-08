\set ON_ERROR_STOP on
BEGIN;
INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000131','QA SIN CONSENTIMIENTO');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000131','hard');
 IF r->>'success'<>'true' THEN RAISE EXCEPTION 'Borrado sin tabla opcional falló: %',r; END IF;
END $$;
ROLLBACK;
