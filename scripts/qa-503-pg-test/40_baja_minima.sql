\set ON_ERROR_STOP on
BEGIN;
SET LOCAL request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
INSERT INTO public.clientes(id,nombre,activo,dni,telefono,kommo_contact_id) VALUES
 ('a0000000-0000-4000-8000-000000000001','QA SINTETICO 1',true,'QA-1','900000002',99000002),
 ('a0000000-0000-4000-8000-000000000002','QA SINTETICO 2',true,'QA-2','+51 900 000 002',99000003),
 ('a0000000-0000-4000-8000-000000000003','QA SIN CONSENTIMIENTO',true,'QA-3','900000003',99000004);
SELECT public.registrar_consentimiento_v5('a0000000-0000-4000-8000-000000000001',NULL,'otorgado','+51900000002','QA TEST','EVIDENCIA SINTETICA','QA',now());
SELECT public.registrar_consentimiento_v5('a0000000-0000-4000-8000-000000000002',NULL,'otorgado','+51900000002','QA TEST','EVIDENCIA SINTETICA','QA',now());
SELECT public.t_assert((SELECT revocados=2 FROM public.registrar_baja_administrativa_v5('QA-EVENTO-COMPARTIDO','900 000 002',NULL,now(),'EVIDENCIA SINTETICA')),'BAJA revokes all shared consents');
SELECT public.t_assert((SELECT count(*)=2 FROM public.consentimientos_promocionales WHERE cliente_id IN ('a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000002') AND estado='revocado'),'shared clients have separate revoked histories');
SELECT public.t_assert((SELECT resultado='duplicado' FROM public.registrar_baja_administrativa_v5('QA-EVENTO-COMPARTIDO','+51900000002',NULL,now(),'EVIDENCIA SINTETICA')),'same event is idempotent');
SELECT public.t_assert((SELECT count(*)=1 FROM public.consentimiento_bajas_v5 WHERE mensaje_id='QA-EVENTO-COMPARTIDO'),'duplicate does not append another event');
SELECT public.t_reject($q$SELECT public.registrar_baja_administrativa_v5('QA-EVENTO-COMPARTIDO','900000004',NULL,now(),'EVIDENCIA SINTETICA')$q$,'reference reused with different phone is rejected','BAJA_REFERENCIA_OTRO_TELEFONO');
SELECT public.t_assert((SELECT resultado='sin_consentimiento' FROM public.registrar_baja_administrativa_v5('QA-EVENTO-SIN-CONSENTIMIENTO','900000003',NULL,now(),'EVIDENCIA SINTETICA')),'BAJA without prior consent');
SELECT public.t_assert((SELECT count(*)=0 FROM public.consentimientos_promocionales WHERE cliente_id='a0000000-0000-4000-8000-000000000003'),'no fictional consent is created');
SELECT public.registrar_consentimiento_v5('a0000000-0000-4000-8000-000000000003',NULL,'otorgado','+51900000003','QA TEST','EVIDENCIA SINTETICA','QA',now());
SELECT public.t_assert(public._v5_motivo_destinatario('a0000000-0000-4000-8000-000000000003',99000004,'+51900000003',NULL,ARRAY[]::text[])='baja','prior BAJA blocks even later consent');

SELECT public.t_assert(public._v5_normalizar_telefono('texto 900000003') IS NULL AND public._v5_normalizar_telefono('+51 (900000003') IS NULL AND public._v5_normalizar_telefono('900000003 ext 2') IS NULL,'SQL rejects ambiguous phone text');
SELECT public.t_assert(public._v5_normalizar_telefono('+51 (900) 000-003')='+51900000003' AND public._v5_normalizar_telefono('+12015550123')='+12015550123','SQL accepts valid national and international formats');
SELECT public.t_assert(ARRAY['a0000000-0000-4000-8000-000000000001'::uuid,'a0000000-0000-4000-8000-000000000002'::uuid,'a0000000-0000-4000-8000-000000000003'::uuid] <@ public.clientes_con_baja_v5(),'projection includes all shared and subsequently granted numbers');
SELECT public.t_assert(NOT has_function_privilege('anon','public.clientes_con_baja_v5()','EXECUTE') AND has_function_privilege('authenticated','public.clientes_con_baja_v5()','EXECUTE'),'projection RPC ACL');
SELECT public.t_assert(NOT has_function_privilege('anon','public.verificar_antes_lanzamiento_qa_v5(uuid,uuid,uuid)','EXECUTE') AND NOT has_function_privilege('authenticated','public.verificar_antes_lanzamiento_qa_v5(uuid,uuid,uuid)','EXECUTE') AND has_function_privilege('service_role','public.verificar_antes_lanzamiento_qa_v5(uuid,uuid,uuid)','EXECUTE'),'prelaunch check is service-only');
SELECT public.t_assert(NOT has_function_privilege('anon','public._v5_motivo_destinatario(uuid,bigint,text,uuid,text[])','EXECUTE') AND NOT has_function_privilege('authenticated','public._v5_motivo_destinatario(uuid,bigint,text,uuid,text[])','EXECUTE'),'recipient helper private');
SELECT public.t_assert(NOT has_function_privilege('anon','public._v5_revocar_baja(text,text,bigint,timestamptz,text,uuid,text)','EXECUTE') AND NOT has_function_privilege('authenticated','public._v5_revocar_baja(text,text,bigint,timestamptz,text,uuid,text)','EXECUTE'),'revocation helper private');
SELECT public.guardar_campana_v5('a0000000-0000-4000-8000-000000000004',jsonb_build_object('nombre','QA BAJA','objetivo','QA','descripcion','','segmentos','[]'::jsonb,'meses','[]'::jsonb,'mensaje','','plantilla','','desde',current_date::text,'hasta',(current_date+1)::text,'programacion','','estado','borrador'),NULL);
SELECT public.t_reject($q$SELECT public.registrar_autorizacion_qa_v5('a0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000004',1,99000004,'+51900000003','EVIDENCIA SINTETICA',now()-interval '1 minute',now()+interval '1 hour')$q$,'new QA after BAJA rejected','QA_BAJA_VIGENTE');
SELECT public.transicion_campana_v5('a0000000-0000-4000-8000-000000000004',1,'en_revision');
SELECT public.t_assert(public.preparar_destinatarios_v5('a0000000-0000-4000-8000-000000000004',1,ARRAY['a0000000-0000-4000-8000-000000000003'::uuid])=0,'preparation excludes BAJA after new grant');
SELECT public.t_assert((SELECT estado='excluido' AND motivo='baja' FROM public.campana_destinatarios WHERE campana_id='a0000000-0000-4000-8000-000000000004'),'prepared recipient retains BAJA reason');
SELECT public.t_reject($q$SELECT public.aprobar_campana_v5('a0000000-0000-4000-8000-000000000004',1,145739,'EVIDENCIA SINTETICA')$q$,'approval cannot approve excluded audience');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
SELECT public.t_reject($q$SELECT public.clientes_con_baja_v5()$q$,'projection rejects non-admin');
SELECT public.t_reject($q$SELECT public.registrar_baja_administrativa_v5('QA-UNAUTHORIZED','900000004',NULL,now(),'EVIDENCIA SINTETICA')$q$,'BAJA rejects non-admin');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
SAVEPOINT qa_vigente;
CREATE TEMP TABLE qa_envios_antes AS SELECT id,estado,intentos,claim_token,solicitado_at,resultado FROM public.campana_destinatarios;
SELECT public.t_assert((SELECT estado='vigente' FROM public.campana_qa_autorizaciones LIMIT 1),'synthetic QA starts active');
SELECT public.registrar_baja_administrativa_v5('QA-EVENTO-AUTORIZACION',(SELECT telefono FROM public.campana_qa_autorizaciones LIMIT 1),NULL,now(),'EVIDENCIA SINTETICA');
SELECT public.t_assert((SELECT estado='revocada' FROM public.campana_qa_autorizaciones LIMIT 1),'BAJA revokes active QA');
SELECT public.t_assert(NOT EXISTS(SELECT 1 FROM public.campana_destinatarios d JOIN qa_envios_antes a USING(id) WHERE ROW(d.estado,d.intentos,d.claim_token,d.solicitado_at,d.resultado) IS DISTINCT FROM ROW(a.estado,a.intentos,a.claim_token,a.solicitado_at,a.resultado)),'BAJA preserves send history and attempts');
ROLLBACK TO SAVEPOINT qa_vigente;
UPDATE public.campana_qa_autorizaciones SET estado='consumida',consumido_at=now(),destinatario_id=(SELECT id FROM public.campana_destinatarios LIMIT 1),resultado='solicitud_aceptada';
CREATE TEMP TABLE qa_consumida_antes AS SELECT to_jsonb(q) AS copia FROM public.campana_qa_autorizaciones q;
SELECT public.registrar_baja_administrativa_v5('QA-EVENTO-TRAS-INTENTO',(SELECT telefono FROM public.campana_qa_autorizaciones LIMIT 1),NULL,now(),'EVIDENCIA SINTETICA');
SELECT public.t_assert((SELECT estado='consumida' FROM public.campana_qa_autorizaciones LIMIT 1),'previous consumed QA preserved');
SELECT public.t_assert((SELECT to_jsonb(q)=a.copia FROM public.campana_qa_autorizaciones q CROSS JOIN qa_consumida_antes a),'all columns of consumed QA remain unchanged');
ROLLBACK;
