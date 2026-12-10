\set ON_ERROR_STOP on
BEGIN;
INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000141','QA CASCADE');
CREATE FUNCTION pg_temp.qa_fallo_cliente() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'QA fallo final'; END $$;
CREATE TRIGGER qa_fallo_cliente BEFORE DELETE ON public.clientes FOR EACH ROW EXECUTE FUNCTION pg_temp.qa_fallo_cliente();
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
SELECT public.guardar_cumpleanos_revision('00000000-0000-4000-8000-000000000141',29,2,NULL);
DO $$ BEGIN
 BEGIN
  PERFORM public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000141','hard');
  RAISE EXCEPTION 'No se observó el fallo';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'QA fallo final' THEN RAISE; END IF; END;
 IF NOT EXISTS (SELECT 1 FROM public.cliente_cumpleanos WHERE cliente_id='00000000-0000-4000-8000-000000000141') THEN RAISE EXCEPTION 'Fecha perdida ante rollback'; END IF;
END $$;
RESET ROLE;
DROP TRIGGER qa_fallo_cliente ON public.clientes;
SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb; BEGIN
 r:=public.admin_gestionar_cliente('00000000-0000-4000-8000-000000000141','hard');
 IF r->>'success'<>'true' THEN RAISE EXCEPTION 'Borrado elegible falló: %',r; END IF;
 IF EXISTS (SELECT 1 FROM public.cliente_cumpleanos WHERE cliente_id='00000000-0000-4000-8000-000000000141') THEN RAISE EXCEPTION 'CASCADE no eliminó cumpleaños'; END IF;
END $$;
ROLLBACK;
