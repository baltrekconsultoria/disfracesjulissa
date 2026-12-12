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
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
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
SELECT public.registrar_baja_administrativa_v5('QA-EVENTO-TRAS-INTENTO',(SELECT telefono FROM public.campana_qa_autorizaciones LIMIT 1),NULL,now(),'EVIDENCIA SINTETICA');
SELECT public.t_assert((SELECT estado='consumida' FROM public.campana_qa_autorizaciones LIMIT 1),'previous consumed QA preserved');
ROLLBACK;
