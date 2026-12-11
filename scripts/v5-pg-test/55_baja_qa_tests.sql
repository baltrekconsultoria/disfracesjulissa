-- BAJA administrativa tras consumir la QA concurrente: número compartido + QA vigente.
SET test.uid='00000000-0000-0000-0000-000000000001';
SELECT public.registrar_consentimiento_v5('f1000000-0000-0000-0000-000000000003',NULL,'otorgado','+51944400003','FORMULARIO','CONSENTIMIENTO COMPARTIDO A','V1',now()-interval '30 minutes');
SELECT public.guardar_campana_v5('60000000-0000-0000-0000-000000000006',public.t_draft(),NULL);
SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000003','60000000-0000-0000-0000-000000000006',1,9003,'+51944400003','QA PARA BAJA',now(),now()+interval '1 hour');
INSERT INTO public.clientes(id,activo,telefono,kommo_contact_id) VALUES('f1000000-0000-0000-0000-000000000004',true,'+51944400003',9004);
INSERT INTO public.t_categoria VALUES('f1000000-0000-0000-0000-000000000004','vip');
SELECT public.registrar_consentimiento_v5('f1000000-0000-0000-0000-000000000004',NULL,'otorgado','+51944400003','FORMULARIO','CONSENTIMIENTO COMPARTIDO B','V1',now()-interval '20 minutes');
SET test.uid='00000000-0000-0000-0000-000000000002';
SELECT public.t_reject($q$ SELECT public.registrar_baja_administrativa_v5('baja-no-admin','+51944400003',9003,now(),'BAJA VERIFICADA') $q$,'operator cannot register administrative BAJA');
SET test.uid='00000000-0000-0000-0000-000000000001';
SELECT public.t_reject($q$ SELECT public.registrar_baja_administrativa_v5('baja-futura','+51944400003',9003,now()+interval '1 day','BAJA FUTURA') $q$,'future BAJA rejected');
SELECT public.t_assert((SELECT resultado='revocado' AND revocados=2 AND qa_revocadas=1 FROM public.registrar_baja_administrativa_v5('baja-compartida','+51944400003',9003,now(),'RESPUESTA BAJA VERIFICADA EN CHAT')),'BAJA revokes shared commercial consents and active QA');
SELECT public.t_assert((SELECT estado='revocada' AND motivo_revocacion='RESPUESTA BAJA VERIFICADA EN CHAT' FROM public.campana_qa_autorizaciones WHERE campana_id='60000000-0000-0000-0000-000000000006'),'BAJA closes QA with administrative evidence');
SELECT public.t_assert((SELECT count(*)=2 FROM public.consentimientos_promocionales k JOIN public.clientes c ON c.id=k.cliente_id WHERE c.id IN('f1000000-0000-0000-0000-000000000003','f1000000-0000-0000-0000-000000000004') AND k.estado='revocado' AND k.origen='KOMMO_BAJA_ADMIN'),'BAJA appends revocation to every shared client');
SELECT public.t_assert((SELECT count(*)=1 FROM public.consentimientos_promocionales WHERE cliente_id='f1000000-0000-0000-0000-000000000002' AND estado='otorgado'),'BAJA leaves other number consent unchanged');
SELECT public.t_assert((SELECT resultado='duplicado' AND revocados=2 AND qa_revocadas=1 FROM public.registrar_baja_administrativa_v5('baja-compartida','+51944400003',9003,now(),'RESPUESTA REPETIDA')),'administrative BAJA idempotent');
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000003','60000000-0000-0000-0000-000000000006',1,9003,'+51944400003','NUEVA QA TRAS BAJA',now(),now()+interval '1 hour') $q$,'BAJA blocks future QA for that number');

-- Privacidad y ausencia de efectos externos en SQL.
SET ROLE authenticated;
SELECT public.t_reject($q$ SELECT * FROM public.campana_qa_autorizaciones $q$,'QA history table private even for authenticated role');
RESET ROLE;
SELECT public.t_assert((SELECT count(*)=3 FROM public.listar_autorizaciones_qa_v5('f1000000-0000-0000-0000-000000000005')),'admin reads QA history with states');
SELECT public.t_assert(NOT EXISTS(SELECT 1 FROM pg_proc WHERE proname IN('registrar_autorizacion_qa_v5','registrar_baja_administrativa_v5','confirmar_antes_de_envio_v5') AND (prosrc ILIKE '%http_post%' OR prosrc ILIKE '%cron.schedule%')),'QA SQL contains no outbound call or cron');
