\set A '''a0000000-0000-4000-8000-000000000001'''
\set B '''b0000000-0000-4000-8000-000000000002'''
\set ADMIN '''00000000-0000-0000-0000-000000000001'''
\set W1 '''11111111-0000-4000-8000-000000000001'''
\set W2 '''11111111-0000-4000-8000-000000000002'''
\set W3 '''11111111-0000-4000-8000-000000000003'''
\set W4 '''11111111-0000-4000-8000-000000000004'''
SET request.jwt.claim.sub=:ADMIN;
-- ── General switch off: nothing can start ──
SELECT public.t_assert(NOT EXISTS(SELECT 1 FROM public.app_internal_config WHERE key='campanas_envio_habilitado'),'general switch absent by default');
SELECT public.t_reject($q$SELECT public.transicion_campana_v5('a0000000-0000-4000-8000-000000000001',1,'en_ejecucion')$q$,'execution rejected while general switch is off','ENVIO_DESHABILITADO');
SELECT public.t_assert((SELECT x->>'bloqueo'='ENVIO_DESHABILITADO' AND (x->>'envio_habilitado')::boolean=false AND (x->>'pendientes')::int=10 AND (x->>'frecuencia_dias')::int=30
 FROM public.estado_ejecucion_campana_v5(:A) x),'admin status shows switch off, 10 pending and conservative 30-day default');
SELECT public.t_assert((SELECT estado='aprobada' FROM public.campanas WHERE id=:A) AND NOT EXISTS(SELECT 1 FROM public.campana_ejecuciones),'rejected execution leaves campaign approved and no lease');
-- ── Permissions ──
SELECT public.t_assert(NOT has_function_privilege('authenticated','public.iniciar_lote_v5(uuid,uuid,integer)','execute') AND NOT has_function_privilege('authenticated','public.cerrar_lote_v5(uuid,uuid,text,text)','execute')
 AND NOT has_function_privilege('authenticated','public.reclamar_destinatarios_v5(uuid,integer)','execute') AND NOT has_function_privilege('authenticated','public.confirmar_antes_de_envio_v5(uuid,uuid)','execute')
 AND NOT has_function_privilege('authenticated','public._v5_motivo_ejecucion(uuid)','execute') AND NOT has_function_privilege('anon','public.estado_ejecucion_campana_v5(uuid)','execute')
 AND NOT has_function_privilege('anon','public.fijar_frecuencia_campanas_v5(integer)','execute')
 AND NOT has_table_privilege('authenticated','public.campana_ejecuciones','select') AND NOT has_table_privilege('anon','public.campana_ejecuciones','select'),'worker functions and lease table are service-only');
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
SELECT public.t_reject($q$SELECT public.estado_ejecucion_campana_v5(NULL)$q$,'non-admin cannot read execution status','No autorizado');
SELECT public.t_reject($q$SELECT public.fijar_frecuencia_campanas_v5(10)$q$,'non-admin cannot change frequency limit','No autorizado');
SELECT public.t_reject($q$SELECT public.transicion_campana_v5('a0000000-0000-4000-8000-000000000001',1,'en_ejecucion')$q$,'non-admin cannot execute','No autorizado');
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
SELECT public.t_reject($q$SELECT public.transicion_campana_v5('a0000000-0000-4000-8000-000000000001',1,'en_ejecucion')$q$,'inactive admin cannot execute','No autorizado');
SET request.jwt.claim.sub=:ADMIN;
-- ── Frequency limit configuration ──
SELECT public.t_reject($q$SELECT public.fijar_frecuencia_campanas_v5(0)$q$,'frequency limit cannot be disabled','FRECUENCIA_INVALIDA');
SELECT public.t_reject($q$SELECT public.fijar_frecuencia_campanas_v5(366)$q$,'frequency limit upper bound','FRECUENCIA_INVALIDA');
SELECT public.t_assert(public.fijar_frecuencia_campanas_v5(45)=45,'admin sets frequency limit');
SELECT public.t_assert(public._v5_frecuencia_dias()=45,'configured frequency limit is read back');
UPDATE public.app_internal_config SET value='abc' WHERE key='campanas_frecuencia_dias';
SELECT public.t_assert(public._v5_frecuencia_dias()=30,'invalid stored frequency falls back to 30 days');
SELECT public.fijar_frecuencia_campanas_v5(30);
-- ── Switch on (isolated only) ──
INSERT INTO public.app_internal_config(key,value) VALUES('campanas_envio_habilitado','true');
SELECT public.t_reject($q$SELECT public.transicion_campana_v5('3f2629f3-02ff-409a-9580-865785a4929c',1,'en_ejecucion')$q$,'QA-only campaign has no general recipients to execute','SIN_PENDIENTES');
SELECT public.t_assert((SELECT estado='en_ejecucion' FROM public.transicion_campana_v5(:A,1,'en_ejecucion')),'approved campaign executes directly, without scheduling');
SELECT public.t_assert((SELECT actor=:ADMIN::uuid AND worker IS NULL AND ultimo_codigo='INICIADA' FROM public.campana_ejecuciones WHERE campana_id=:A),'execution records the responsible administrator');
-- ── Single worker lease ──
SET request.jwt.claim.sub=''; SET ROLE service_role;
SELECT public.t_assert(public.iniciar_lote_v5(:A,:W1,240)@>'{"ok":true,"pendientes":10}','first worker takes the lease');
SELECT public.t_assert(public.iniciar_lote_v5(:A,:W2,240)->>'codigo'='OCUPADO','second simultaneous worker is rejected');
SELECT public.t_assert(public.iniciar_lote_v5(:A,:W1,240)@>'{"ok":true}','owner renews the lease');
RESET ROLE; SELECT public.t_assert((SELECT lotes=1 FROM public.campana_ejecuciones WHERE campana_id=:A),'renewal does not count a new batch'); SET ROLE service_role;
SELECT public.t_assert(public.cerrar_lote_v5(:A,:W2,'liberar','X')->>'codigo'='NO_PROPIETARIO','non-owner cannot close the batch');
-- ── One attempt per recipient; accepted is not delivery ──
SELECT public.t_assert(public.t_claim(:A,'c1')=1,'claims the first pending recipient');
SELECT public.t_assert(public.t_confirm('c1'),'pre-send confirmation passes for valid consent');
SELECT public.t_assert(NOT public.t_confirm('c1'),'the same reservation can never be confirmed twice');
SELECT public.t_assert(public.t_result('c1','solicitud_aceptada','{"codigo":"HTTP_202"}'),'accepted result stored');
SELECT public.t_assert(public.t_estado(:A,1)='solicitud_aceptada' AND (SELECT intentos=1 FROM public.campana_destinatarios WHERE campana_id=:A AND cliente_id=public.t_cid(1)),'accepted by Kommo, one attempt, not delivery');
SELECT public.t_assert(NOT public.t_result('c1','incierto','{}'),'late duplicate result is fenced by token');
-- ── BAJA, revocation and number change between reservation and launch ──
SELECT public.t_assert(public.t_claim(:A,'c2')=2,'claims recipient 2');
RESET ROLE; SET request.jwt.claim.sub=:ADMIN;
SELECT public.registrar_baja_administrativa_v5('SYN-BAJA-2',public.t_tel(2),NULL,now(),'EVIDENCIA SINTETICA');
SET request.jwt.claim.sub=''; SET ROLE service_role;
SELECT public.t_assert(NOT public.t_confirm('c2') AND public.t_estado(:A,2)='excluido:baja','BAJA after reservation blocks the launch');
SELECT public.t_assert(public.t_claim(:A,'c3')=3,'claims recipient 3');
RESET ROLE; SET request.jwt.claim.sub=:ADMIN;
SELECT public.registrar_consentimiento_v5(public.t_cid(3),1,'revocado',public.t_tel(3),'SOLICITUD SINTETICA','EVIDENCIA SINTETICA','V1',now());
SET request.jwt.claim.sub=''; SET ROLE service_role;
SELECT public.t_assert(NOT public.t_confirm('c3') AND public.t_estado(:A,3)='excluido:revocado','revocation after reservation blocks the launch');
SELECT public.t_assert(public.t_claim(:A,'c4')=4,'claims recipient 4');
RESET ROLE; UPDATE public.clientes SET telefono='+51900099904' WHERE id=public.t_cid(4); SET ROLE service_role;
SELECT public.t_assert(NOT public.t_confirm('c4') AND public.t_estado(:A,4)='excluido:telefono_cambio','consent is bound to the exact number');
-- ── Pause is effective for everything not yet sent ──
SELECT public.t_assert(public.t_claim(:A,'c5')=5,'claims recipient 5');
RESET ROLE; SET request.jwt.claim.sub=:ADMIN;
SELECT public.transicion_campana_v5(:A,1,'pausada');
SET request.jwt.claim.sub=''; SET ROLE service_role;
SELECT public.t_assert(NOT public.t_confirm('c5') AND public.t_estado(:A,5)='pendiente','paused: reserved recipient returns to pending without launch');
SELECT public.t_assert(public.t_claim(:A,'x') IS NULL,'paused campaign reserves nothing');
SELECT public.t_assert(public.iniciar_lote_v5(:A,:W1,240)->>'codigo'='NO_EN_EJECUCION','worker stops when paused');
RESET ROLE; SELECT public.t_assert((SELECT worker IS NULL FROM public.campana_ejecuciones WHERE campana_id=:A),'paused worker releases the lease'); SET ROLE service_role;
RESET ROLE; SET request.jwt.claim.sub=:ADMIN;
SELECT public.transicion_campana_v5(:A,1,'en_ejecucion');
SELECT public.t_assert((SELECT ultimo_codigo='REANUDADA' FROM public.campana_ejecuciones WHERE campana_id=:A),'resume recorded');
SET request.jwt.claim.sub=''; SET ROLE service_role;
SELECT public.t_assert(public.iniciar_lote_v5(:A,:W3,240)@>'{"ok":true}','new worker after resume');
-- ── Uncertain is terminal; 429 (provably not received) may be confirmed again ──
SELECT public.t_assert(public.t_claim(:A,'c5')=5 AND public.t_confirm('c5') AND public.t_result('c5','pendiente','{"codigo":"TIMEOUT"}'),'timeout after request stored');
SELECT public.t_assert(public.t_estado(:A,5)='incierto:TIMEOUT','timeout after request becomes uncertain, never pending');
SELECT public.t_assert(public.t_claim(:A,'c6')=6 AND public.t_confirm('c6') AND public.t_result('c6','pendiente','{"codigo":"HTTP_429","no_recibido":true}'),'429 stored');
SELECT public.t_assert(public.t_estado(:A,6)='pendiente' AND (SELECT solicitado_at IS NULL FROM public.campana_destinatarios WHERE campana_id=:A AND cliente_id=public.t_cid(6)),'429 returns to pending without a request mark');
SELECT public.t_assert(public.t_claim(:A,'c6')=6 AND public.t_confirm('c6') AND public.t_result('c6','solicitud_aceptada','{"codigo":"HTTP_202"}'),'429 recipient can be confirmed again and accepted once');
-- ── Crash recovery: reserved-only returns to pending; possibly-sent becomes uncertain ──
SELECT public.t_assert(public.t_claim(:A,'c7')=7,'claims 7 (never confirmed)');
SELECT public.t_assert(public.t_claim(:A,'c8')=8 AND public.t_confirm('c8'),'claims and confirms 8 (worker dies before result)');
RESET ROLE; UPDATE public.campana_ejecuciones SET lease_until=now()-interval '1 minute' WHERE campana_id=:A; SET ROLE service_role;
SELECT public.t_assert(public.iniciar_lote_v5(:A,:W4,240)@>'{"ok":true,"recuperados":1,"inciertos_recuperados":1}','expired lease is taken over with recovery');
SELECT public.t_assert(public.t_estado(:A,7)='pendiente' AND public.t_estado(:A,8)='incierto:TRABAJADOR_INTERRUMPIDO','interrupted worker: unsent back to pending, possibly sent is uncertain');
SELECT public.t_assert(NOT public.t_result('c8','solicitud_aceptada','{"codigo":"HTTP_202"}') AND NOT public.t_confirm('c7'),'stale worker can neither write nor launch');
SELECT public.t_assert(public.iniciar_lote_v5(:A,:W3,240)->>'codigo'='OCUPADO','stale worker cannot renew');
-- ── Finish the rest and close automatically ──
SELECT public.t_assert(public.t_claim(:A,'c7')=7 AND public.t_confirm('c7') AND public.t_result('c7','error_definitivo','{"codigo":"HTTP_404"}'),'definitive rejection stored');
SELECT public.t_assert(public.t_claim(:A,'c9')=9 AND public.t_confirm('c9') AND public.t_result('c9','solicitud_aceptada','{"codigo":"HTTP_202"}'),'9 accepted');
SELECT public.t_assert(public.cerrar_lote_v5(:A,:W4,'liberar','LOTE_COMPLETO')@>'{"ok":true,"estado":"en_ejecucion","pendientes":1}','batch end with pending keeps running and releases lease');
SELECT public.t_assert(public.iniciar_lote_v5(:A,:W1,240)@>'{"ok":true,"pendientes":1}','next chained batch takes the lease');
SELECT public.t_assert(public.t_claim(:A,'c10')=10 AND public.t_confirm('c10') AND public.t_result('c10','solicitud_aceptada','{"codigo":"HTTP_202"}'),'10 accepted');
SELECT public.t_assert(public.t_claim(:A,'x') IS NULL,'nothing left; accepted, uncertain and rejected are never reserved again');
SELECT public.t_assert(public.cerrar_lote_v5(:A,:W1,'liberar','LOTE_COMPLETO')@>'{"ok":true,"estado":"finalizada","codigo":"FINALIZADA"}','campaign finishes automatically when nothing is pending');
RESET ROLE; SET request.jwt.claim.sub=:ADMIN;
SELECT public.t_assert((SELECT user_id=:ADMIN::uuid AND despues->>'estado'='finalizada' FROM public.campana_cambios WHERE campana_id=:A ORDER BY created_at DESC,id DESC LIMIT 1),'automatic closure is audited under the launching administrator');
SELECT public.t_assert((SELECT x->'exclusiones'=jsonb_build_object('consentimiento',1,'baja',1,'revocado',1,'telefono_cambio',1) AND (x->>'pendientes')::int=0 AND NOT (x->>'trabajador_activo')::boolean
 FROM public.estado_ejecucion_campana_v5(:A) x),'status reports real exclusions by reason');
SELECT public.t_assert((SELECT jsonb_object_agg(estado,total)=jsonb_build_object('solicitud_aceptada',4,'incierto',2,'error_definitivo',1,'excluido',4) FROM public.indicadores_campana_v5(:A)),'indicators: 4 accepted, 2 uncertain, 1 rejected, 4 excluded; none counted as delivered');
SELECT public.t_reject($q$SELECT public.transicion_campana_v5('a0000000-0000-4000-8000-000000000001',1,'en_ejecucion')$q$,'finished campaign cannot be executed again','Transición no permitida');
-- ── Frequency limit between campaigns ──
SELECT public.t_campana(:B,'CAMPANA B',ARRAY[public.t_cid(1),public.t_cid(11),public.t_cid(12)]);
SELECT public.transicion_campana_v5(:B,1,'en_ejecucion');
SET request.jwt.claim.sub=''; SET ROLE service_role;
SELECT public.iniciar_lote_v5(:B,:W1,240);
SELECT public.t_assert(public.t_claim(:B,'b11')=11 AND public.t_estado(:B,1)='excluido:frecuencia','recipient contacted by another campaign within the limit is excluded');
RESET ROLE;
UPDATE public.campana_destinatarios SET solicitado_at=now()-interval '31 days' WHERE campana_id=:A AND cliente_id=public.t_cid(9);
SELECT public.t_assert(public._v5_motivo_frecuencia(:B,public.t_cid(9),910009,public.t_tel(9)) IS NULL,'older than the limit no longer blocks');
SET request.jwt.claim.sub=:ADMIN; SELECT public.fijar_frecuencia_campanas_v5(60);
SELECT public.t_assert(public._v5_motivo_frecuencia(:B,public.t_cid(9),910009,public.t_tel(9))='frecuencia','a longer configured limit blocks again');
SELECT public.t_assert(public._v5_motivo_frecuencia(:B,public.t_cid(7),910007,public.t_tel(7)) IS NULL,'a definitive Kommo rejection does not count as a contact');
SELECT public.fijar_frecuencia_campanas_v5(30);
-- ── Cancel is effective for reserved-but-unsent ──
SELECT public.transicion_campana_v5(:B,1,'cancelada');
SELECT public.t_assert(public.t_estado(:B,11)='cancelado:cancelada' AND public.t_estado(:B,12)='cancelado:cancelada','cancel stops pending and reserved recipients');
SET request.jwt.claim.sub=''; SET ROLE service_role;
SELECT public.t_assert(NOT public.t_confirm('b11'),'cancelled reservation cannot launch');
SELECT public.t_assert(public.iniciar_lote_v5(:B,:W1,240)->>'codigo'='NO_EN_EJECUCION','worker stops on cancelled campaign');
RESET ROLE; SET request.jwt.claim.sub=:ADMIN;
-- ── Validity window and promotion bound to the approval ──
SELECT public.t_campana('d0000000-0000-4000-8000-000000000004','CAMPANA VENCIDA',public.t_ids(14,15),current_date-10,current_date-5);
SELECT public.t_reject($q$SELECT public.transicion_campana_v5('d0000000-0000-4000-8000-000000000004',1,'en_ejecucion')$q$,'campaign outside its validity dates cannot run','FUERA_DE_VIGENCIA');
INSERT INTO public.promociones(id,nombre,tipo,descuento_tipo,descuento_valor,activo) VALUES('e1000000-0000-4000-8000-000000000001','PROMO SINTETICA','general','porcentaje',10,true);
SELECT public.t_campana('e0000000-0000-4000-8000-000000000005','CAMPANA PROMO',public.t_ids(16,17),current_date-1,current_date+2,
 (SELECT jsonb_build_object('id',id,'version',version,'nombre',nombre) FROM public.promociones WHERE id='e1000000-0000-4000-8000-000000000001'));
UPDATE public.promociones SET descuento_valor=20 WHERE id='e1000000-0000-4000-8000-000000000001';
SELECT public.t_assert((SELECT version=2 FROM public.promociones WHERE id='e1000000-0000-4000-8000-000000000001'),'promotion edit bumps its version');
SELECT public.t_reject($q$SELECT public.transicion_campana_v5('e0000000-0000-4000-8000-000000000005',1,'en_ejecucion')$q$,'promotion changed after approval blocks execution','PROMOCION_CAMBIO');
-- ── Turning the switch off pauses a running campaign; evaluation cap per call ──
SELECT public.t_campana('f0000000-0000-4000-8000-000000000006','CAMPANA CORTE',public.t_ids(18,47));
SELECT public.transicion_campana_v5('f0000000-0000-4000-8000-000000000006',1,'en_ejecucion');
DO $$ DECLARE g integer; BEGIN FOR g IN 18..47 LOOP
 PERFORM public.registrar_consentimiento_v5(public.t_cid(g),1,'revocado',public.t_tel(g),'SOLICITUD SINTETICA','EVIDENCIA SINTETICA','V1',now());
END LOOP; END $$;
SET request.jwt.claim.sub=''; SET ROLE service_role;
SELECT public.iniciar_lote_v5('f0000000-0000-4000-8000-000000000006',:W1,240);
SELECT public.t_assert(public.t_claim('f0000000-0000-4000-8000-000000000006','x') IS NULL,'all evaluated recipients were excluded');
SELECT public.t_assert((SELECT count(*)=25 FROM public.campana_destinatarios WHERE campana_id='f0000000-0000-4000-8000-000000000006' AND estado='excluido'),'one reservation call evaluates at most 25 recipients');
RESET ROLE; DELETE FROM public.app_internal_config WHERE key='campanas_envio_habilitado'; SET ROLE service_role;
SELECT public.t_assert(public.iniciar_lote_v5('f0000000-0000-4000-8000-000000000006',:W1,240)@>'{"ok":false,"codigo":"ENVIO_DESHABILITADO","estado":"pausada"}','switching off pauses the running campaign');
SELECT public.t_assert((SELECT estado='pausada' FROM public.campanas WHERE id='f0000000-0000-4000-8000-000000000006') AND public.t_claim('f0000000-0000-4000-8000-000000000006','x') IS NULL,'nothing is reserved after switching off');
RESET ROLE; SET request.jwt.claim.sub=:ADMIN;
SELECT public.t_reject($q$SELECT public.transicion_campana_v5('f0000000-0000-4000-8000-000000000006',1,'en_ejecucion')$q$,'resume rejected while switched off','ENVIO_DESHABILITADO');
INSERT INTO public.app_internal_config(key,value) VALUES('campanas_envio_habilitado','true');
-- QA circuit untouched by general execution
SET request.jwt.claim.sub=''; SET ROLE service_role;
SELECT public.t_assert((SELECT count(*)=0 FROM public.reclamar_destinatarios_v5('3f2629f3-02ff-409a-9580-865785a4929c',5)),'QA recipients are never reserved by general execution');
RESET ROLE;
