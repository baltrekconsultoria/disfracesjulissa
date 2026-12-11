-- No live data: this entire regression fixture rolls back in ephemeral PostgreSQL.
BEGIN;
SET test.uid='00000000-0000-0000-0000-000000000001';
DO $$ DECLARE v text; BEGIN
 FOREACH v IN ARRAY ARRAY['964611716','51964611716','051964611716','+51964611716','964 611 716','+51 (964) 611-716','051-964.611.716'] LOOP
  PERFORM public.t_assert(public._v5_normalizar_telefono(v)='+51964611716','Peru equivalent: '||v);
  PERFORM public.t_assert(public._v5_mismo_telefono(v,'+51964611716') AND public._v5_mismo_telefono('+51964611716',v),'symmetric national/international: '||v);
 END LOOP;
 FOREACH v IN ARRAY ARRAY['',' ','invalid964611716','+999123456789','96461171','123456789','+5112345678','+5196461171','+51+964611716','++51964611716','+51964611716 ext 1','+51(964611716'] LOOP
  PERFORM public.t_assert(public._v5_normalizar_telefono(v) IS NULL,'invalid closed: '||v);
 END LOOP;
 PERFORM public.t_assert(public._v5_normalizar_telefono(NULL) IS NULL AND NOT public._v5_mismo_telefono(NULL,NULL),'NULL never an identity');
 PERFORM public.t_assert(NOT public._v5_mismo_telefono('964611716','964611717'),'different phone rejected');
 PERFORM public.t_assert(public._v5_normalizar_telefono('+1 (415) 555-2671')='+14155552671','US explicit valid preserved');
 PERFORM public.t_assert(public._v5_normalizar_telefono('+34 612 345 678')='+34612345678','Spain explicit valid preserved');
 FOREACH v IN ARRAY ARRAY['+12015550123','+447400123456','+34612345678','+5491123456789','+5511961234567','+56221234567','+573211234567','+522221234567','+33612345678','+4915123456789','+819012345678','+918123456789','+61412345678'] LOOP
  PERFORM public.t_assert(public._v5_normalizar_telefono(v)=v,'installed frontend numbering-plan parity: '||v);
 END LOOP;
 PERFORM public.t_assert(public._v5_normalizar_telefono('14155552671') IS NULL,'foreign without plus ambiguous');
END $$;
INSERT INTO public.clientes(id,activo,telefono,kommo_contact_id) VALUES('f2000000-0000-0000-0000-000000000001',true,'964611716',99001);
INSERT INTO public.t_categoria VALUES('f2000000-0000-0000-0000-000000000001','vip');
SELECT public.guardar_campana_v5('70000000-0000-0000-0000-000000000001',public.t_draft(),NULL);
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f2000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1,99001,'','QA INVALIDA',now(),now()+interval '1 hour') $q$,'empty QA phone rejected');
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f2000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1,99001,'+999123456789','QA INVALIDA',now(),now()+interval '1 hour') $q$,'invalid QA phone rejected');
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f2000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',2,99001,'+51964611716','QA VERSION',now(),now()+interval '1 hour') $q$,'wrong campaign version remains rejected');
DO $$ DECLARE v text; BEGIN
 FOREACH v IN ARRAY ARRAY[NULL,'','invalid','96461171'] LOOP
  UPDATE public.clientes SET telefono=v WHERE id='f2000000-0000-0000-0000-000000000001';
  PERFORM public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f2000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1,99001,'+51964611716','QA FICHA INVALIDA',now(),now()+interval '1 hour') $q$,'invalid stored phone cannot authorize');
 END LOOP;
 UPDATE public.clientes SET telefono='964611716' WHERE id='f2000000-0000-0000-0000-000000000001';
 BEGIN
  UPDATE public.clientes SET telefono='+51964611716' WHERE id='f2000000-0000-0000-0000-000000000001';
  PERFORM public.t_assert((SELECT telefono='+51964611716' FROM public.registrar_autorizacion_qa_v5('f2000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1,99001,'964611716','QA INVERSA',now(),now()+interval '1 hour')),'international stored vs national submitted grant');
  RAISE SQLSTATE 'Z0001'; -- rolls back only this synthetic grant
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN NULL;
 END;
END $$;
INSERT INTO public.clientes(id,activo,telefono,kommo_contact_id) VALUES('f2000000-0000-0000-0000-000000000002',true,'+51 964 611 716',99002);
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f2000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1,99001,'+51964611716','QA COMPARTIDA',now(),now()+interval '1 hour') $q$,'mixed-format shared client blocks grant');
UPDATE public.clientes SET activo=false WHERE id='f2000000-0000-0000-0000-000000000002';
SELECT public.t_assert((SELECT telefono='+51964611716' FROM public.registrar_autorizacion_qa_v5('f2000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1,99001,'+51 (964) 611-716','QA HISTORICA',now(),now()+interval '2 hours')),'historical client grant stores canonical QA phone');
SELECT public.t_assert((SELECT telefono='964611716' FROM public.clientes WHERE id='f2000000-0000-0000-0000-000000000001'),'QA never rewrites client phone');
SELECT public.t_assert(NOT EXISTS(SELECT 1 FROM public.consentimientos_promocionales WHERE cliente_id='f2000000-0000-0000-0000-000000000001'),'QA still creates no consent');
UPDATE public.clientes SET telefono='051 964 611 716' WHERE id='f2000000-0000-0000-0000-000000000001';
SELECT public.t_assert(public._v5_motivo_qa(q.id,q.campana_id,q.campana_revision,q.cliente_id,q.kommo_contact_id,'964611716') IS NULL,'format change preserves QA identity') FROM public.campana_qa_autorizaciones q WHERE q.campana_id='70000000-0000-0000-0000-000000000001';
UPDATE public.clientes SET telefono='964611717' WHERE id='f2000000-0000-0000-0000-000000000001';
SELECT public.t_assert(public._v5_motivo_qa(q.id,q.campana_id,q.campana_revision,q.cliente_id,q.kommo_contact_id,q.telefono)='telefono_cambio','actual number change blocks QA') FROM public.campana_qa_autorizaciones q WHERE q.campana_id='70000000-0000-0000-0000-000000000001';
UPDATE public.clientes SET telefono='964611716' WHERE id='f2000000-0000-0000-0000-000000000001';
SELECT public.transicion_campana_v5('70000000-0000-0000-0000-000000000001',1,'en_revision');
SELECT public.t_assert(public.preparar_destinatarios_v5('70000000-0000-0000-0000-000000000001',1,ARRAY['f2000000-0000-0000-0000-000000000001'::uuid])=1,'full historical QA audience prepared');
SELECT public.t_assert((SELECT telefono='+51964611716' AND consentimiento_id IS NULL AND qa_autorizacion_id IS NOT NULL FROM public.campana_destinatarios WHERE campana_id='70000000-0000-0000-0000-000000000001'),'QA queue canonical and separate');
CREATE TEMP TABLE fingerprint AS SELECT public._v5_huella_audiencia('70000000-0000-0000-0000-000000000001',1) AS hash;
UPDATE public.campana_destinatarios SET telefono='964611716' WHERE campana_id='70000000-0000-0000-0000-000000000001';
SELECT public.t_assert((SELECT hash=public._v5_huella_audiencia('70000000-0000-0000-0000-000000000001',1) FROM fingerprint),'equivalent representation preserves approval fingerprint');
SELECT public.t_assert((SELECT destinatarios=1 FROM public.aprobar_campana_v5('70000000-0000-0000-0000-000000000001',1,145739,'huella-normalizada')),'historical QA approval succeeds');
SELECT public.t_assert(public._v5_aprobacion_vigente('70000000-0000-0000-0000-000000000001') IS NOT NULL,'canonical approval valid');
UPDATE public.campana_destinatarios SET telefono='964611717' WHERE campana_id='70000000-0000-0000-0000-000000000001';
SELECT public.t_assert(public._v5_aprobacion_vigente('70000000-0000-0000-0000-000000000001') IS NULL,'different number invalidates approval');
UPDATE public.campana_destinatarios SET telefono='+51964611716' WHERE campana_id='70000000-0000-0000-0000-000000000001';
-- Raw variants cannot bypass the canonical recipient uniqueness constraint.
SELECT public.t_reject($q$ INSERT INTO public.campana_destinatarios(campana_id,campana_revision,cliente_id,kommo_contact_id,telefono,idempotencia,estado) VALUES('70000000-0000-0000-0000-000000000001',1,'f2000000-0000-0000-0000-000000000002',99002,'964611716','normalizacion-duplicado','pendiente') $q$,'canonical index rejects equivalent duplicate recipients');
-- Commercial consent uses the same identity but remains separate from QA.
SELECT public.t_assert((SELECT telefono='+51964611716' FROM public.registrar_consentimiento_v5('f2000000-0000-0000-0000-000000000001',NULL,'otorgado','964 611 716','FORMULARIO','CONSENTIMIENTO SINTETICO','V1',now())),'commercial grant matches historical phone');
SELECT public.t_assert(public._v5_motivo_destinatario('f2000000-0000-0000-0000-000000000001',99001,'051964611716',NULL,ARRAY['vip']) IS NULL,'commercial eligibility handles historical phone');
UPDATE public.clientes SET activo=true WHERE id='f2000000-0000-0000-0000-000000000002';
SELECT public.t_assert(public._v5_motivo_destinatario('f2000000-0000-0000-0000-000000000001',99001,'+51964611716',NULL,ARRAY['vip'])='duplicado_telefono','commercial mixed-format shared number excluded');
SELECT public.t_assert(public._v5_motivo_qa(q.id,q.campana_id,q.campana_revision,q.cliente_id,q.kommo_contact_id,q.telefono)='duplicado_telefono','QA mixed-format shared number excluded') FROM public.campana_qa_autorizaciones q WHERE q.campana_id='70000000-0000-0000-0000-000000000001';
-- Synthetic historical append-only record, inserted directly only in the isolated fixture.
INSERT INTO public.consentimientos_promocionales(cliente_id,revision,estado,telefono,origen,evidencia,texto_version,ocurrido_at,registrado_por) VALUES('f2000000-0000-0000-0000-000000000002',1,'otorgado','964611716','FORMULARIO','CONSENTIMIENTO COMPARTIDO','V1',now(),'00000000-0000-0000-0000-000000000001');
SELECT public.t_assert((SELECT revocados=2 AND qa_revocadas=1 FROM public.registrar_baja_administrativa_v5('normalizacion-baja','051-964-611-716',99001,now(),'BAJA VERIFICADA SINTETICA')),'BAJA revokes both formats and QA');
SELECT public.t_assert((SELECT resultado='duplicado' AND revocados=2 AND qa_revocadas=1 FROM public.registrar_baja_administrativa_v5('normalizacion-baja','+51964611716',99001,now(),'BAJA REPETIDA SINTETICA')),'BAJA remains idempotent across formats');
SELECT public.t_assert((SELECT telefono='+51964611716' FROM public.consentimiento_bajas_v5 WHERE mensaje_id='normalizacion-baja'),'BAJA stored canonical');
SELECT public.t_assert((SELECT count(*)=2 FROM public.consentimientos_promocionales WHERE cliente_id IN('f2000000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000002') AND estado='revocado'),'BAJA appends both revocations');
SELECT public.t_assert(NOT has_function_privilege('anon','public._v5_normalizar_telefono(text)','EXECUTE') AND NOT has_function_privilege('authenticated','public._v5_mismo_telefono(text,text)','EXECUTE'),'normalization helpers private');
ROLLBACK;
