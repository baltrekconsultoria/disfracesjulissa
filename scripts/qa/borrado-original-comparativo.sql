\set ON_ERROR_STOP on
-- Reproduce ordered statements used by main's Edge handler, not HTTP/auth.
-- Each statement autocommits, as separate PostgREST requests do.
INSERT INTO public.clientes(id,nombre) VALUES ('00000000-0000-4000-8000-000000000131','QA COMPARATIVO');
INSERT INTO public.contratos(numero_contrato,cliente_id,cliente_nombre_snapshot) VALUES ('QA-COMPARATIVO','00000000-0000-4000-8000-000000000131','QA');
INSERT INTO public.disfraces(id,nombre) VALUES ('00000000-0000-4000-8000-000000000132','QA COMPARATIVO');
INSERT INTO public.alquileres(id,disfraz_id,cliente_id,user_id,numero_contrato,estado) VALUES ('00000000-0000-4000-8000-000000000133','00000000-0000-4000-8000-000000000132','00000000-0000-4000-8000-000000000131','00000000-0000-4000-8000-000000000001','QA-COMPARATIVO','devuelto');
INSERT INTO public.alquiler_pagos(numero_contrato,monto) VALUES ('QA-COMPARATIVO',10);
INSERT INTO public.kommo_envios(numero_contrato,tipo,cliente_id) VALUES ('QA-COMPARATIVO','ACEPTADO','00000000-0000-4000-8000-000000000131');
DO $$ BEGIN IF to_regclass('public.cliente_cumpleanos') IS NOT NULL THEN EXECUTE 'INSERT INTO public.cliente_cumpleanos(cliente_id,dia,mes,actualizado_por) VALUES ($1,29,2,$2)' USING '00000000-0000-4000-8000-000000000131'::uuid,'00000000-0000-4000-8000-000000000001'::uuid; END IF; END $$;
DELETE FROM public.alquiler_pagos WHERE numero_contrato='QA-COMPARATIVO';
DELETE FROM public.kommo_envios WHERE numero_contrato='QA-COMPARATIVO';
DELETE FROM public.contrato_correcciones WHERE numero_contrato='QA-COMPARATIVO';
UPDATE public.traslados SET alquiler_id=NULL WHERE alquiler_id='00000000-0000-4000-8000-000000000133';
DELETE FROM public.alquileres WHERE cliente_id='00000000-0000-4000-8000-000000000131';
DELETE FROM public.contratos WHERE cliente_id='00000000-0000-4000-8000-000000000131';
UPDATE public.kommo_prereservas SET cliente_id=NULL WHERE cliente_id='00000000-0000-4000-8000-000000000131';
DELETE FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000131';
DO $$ DECLARE v_birthday_exists boolean; BEGIN
 IF EXISTS(SELECT FROM public.clientes WHERE id='00000000-0000-4000-8000-000000000131') OR EXISTS(SELECT FROM public.kommo_envios WHERE numero_contrato='QA-COMPARATIVO') OR EXISTS(SELECT FROM public.alquiler_pagos WHERE numero_contrato='QA-COMPARATIVO') OR EXISTS(SELECT FROM public.contratos WHERE numero_contrato='QA-COMPARATIVO') THEN RAISE EXCEPTION 'Borrado comparativo incompleto'; END IF;
 IF to_regclass('public.cliente_cumpleanos') IS NOT NULL THEN
  EXECUTE 'SELECT EXISTS(SELECT FROM public.cliente_cumpleanos WHERE cliente_id=$1)' INTO v_birthday_exists USING '00000000-0000-4000-8000-000000000131'::uuid;
  IF v_birthday_exists THEN RAISE EXCEPTION 'Cascade no aplicado'; END IF;
 END IF;
END $$;
DELETE FROM public.disfraces WHERE id='00000000-0000-4000-8000-000000000132';
