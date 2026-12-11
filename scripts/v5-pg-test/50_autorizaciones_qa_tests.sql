-- Autorizaciones QA separadas. Datos 100% sintéticos; PostgreSQL efímero, sin red.
SET test.uid='00000000-0000-0000-0000-000000000001';
INSERT INTO public.clientes(id,activo,telefono,kommo_contact_id) VALUES
 ('f1000000-0000-0000-0000-000000000001',true,'+51944400001',9001),
 ('f1000000-0000-0000-0000-000000000002',true,'+51944400002',9002),
 ('f1000000-0000-0000-0000-000000000003',true,'+51944400003',9003),
 ('f1000000-0000-0000-0000-000000000005',true,'+51944400005',9005),
 ('f1000000-0000-0000-0000-000000000006',true,'+51944400006',9006);
INSERT INTO public.t_categoria SELECT id,'vip' FROM public.clientes WHERE id::text LIKE 'f1%';
SELECT public.registrar_consentimiento_v5('f1000000-0000-0000-0000-000000000002',NULL,'otorgado','+51944400002','FORMULARIO','CONSENTIMIENTO COMERCIAL PREVIO','V1',now()-interval '1 hour');

-- El antiguo marcador ya no puede almacenarse como consentimiento comercial.
SELECT public.t_reject($q$ SELECT public.registrar_consentimiento_v5('f1000000-0000-0000-0000-000000000001',NULL,'otorgado','+51944400001','AUTORIZACION QA PRUEBA UNICA','EVIDENCIA QA','QA-PRUEBA-UNICA',now()) $q$,'legacy QA marker rejected as commercial consent');
SELECT public.guardar_campana_v5('60000000-0000-0000-0000-000000000001',public.t_draft(),NULL);
SELECT public.guardar_campana_v5('60000000-0000-0000-0000-000000000002',public.t_draft(),NULL);
SET test.uid='00000000-0000-0000-0000-000000000002';
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1,9001,'+51944400001','EVIDENCIA QA',now(),now()+interval '1 hour') $q$,'operator cannot grant QA');
SET test.uid='00000000-0000-0000-0000-000000000003';
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1,9001,'+51944400001','EVIDENCIA QA',now(),now()+interval '1 hour') $q$,'inactive admin cannot grant QA');
SET test.uid='00000000-0000-0000-0000-000000000001';
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1,9001,'+51944400001','EVIDENCIA QA',now(),now()+interval '49 hours') $q$,'QA over 48 hours rejected');

-- Otorgamiento sin ningún consentimiento comercial; alcance privado exacto.
-- Caracterización del defecto de 0029: un teléfono histórico equivalente se rechaza.
-- No certifica una corrección SQL: cambiar este caso a éxito solo al autorizarla.
DO $$
DECLARE caso record; codigo text;
BEGIN
 FOR caso IN SELECT * FROM (VALUES
  ('f1000000-0000-0000-0000-000000000099'::uuid,9001::bigint,'+51944400001'::text,'cliente inexistente'),
  ('f1000000-0000-0000-0000-000000000001'::uuid,9999::bigint,'+51944400001'::text,'contacto distinto'),
  ('f1000000-0000-0000-0000-000000000001'::uuid,9001::bigint,'+51944499999'::text,'numero realmente distinto')
 ) AS v(cliente,contacto,telefono,descripcion) LOOP
  codigo:=NULL;
  BEGIN
   PERFORM public.registrar_autorizacion_qa_v5(caso.cliente,'60000000-0000-0000-0000-000000000001',1,caso.contacto,caso.telefono,'EVIDENCIA QA',now(),now()+interval '1 hour');
  EXCEPTION WHEN OTHERS THEN codigo:=SQLERRM;
  END;
  PERFORM public.t_assert(codigo IS NOT DISTINCT FROM 'QA_IDENTIDAD',caso.descripcion||' devuelve QA_IDENTIDAD exacto');
 END LOOP;
 UPDATE public.clientes SET telefono='944400001' WHERE id='f1000000-0000-0000-0000-000000000001';
 codigo:=NULL;
 BEGIN
  PERFORM public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1,9001,'+51944400001','EVIDENCIA QA',now(),now()+interval '1 hour');
 EXCEPTION WHEN OTHERS THEN codigo:=SQLERRM;
 END;
 PERFORM public.t_assert(codigo IS NOT DISTINCT FROM 'QA_IDENTIDAD','0029 rejects equivalent historical phone (known defect)');
 UPDATE public.clientes SET telefono='+51944400001',activo=false WHERE id='f1000000-0000-0000-0000-000000000001';
 codigo:=NULL;
 BEGIN
  PERFORM public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1,9001,'+51944400001','EVIDENCIA QA',now(),now()+interval '1 hour');
 EXCEPTION WHEN OTHERS THEN codigo:=SQLERRM;
 END;
 PERFORM public.t_assert(codigo IS NOT DISTINCT FROM 'QA_IDENTIDAD','archived client returns QA_IDENTIDAD');
 UPDATE public.clientes SET activo=true WHERE id='f1000000-0000-0000-0000-000000000001';
 PERFORM public.t_assert(NOT EXISTS(SELECT 1 FROM public.campana_qa_autorizaciones WHERE campana_id='60000000-0000-0000-0000-000000000001'),'identity rejection creates no QA authorization');
END $$;
SELECT public.t_assert((SELECT estado='vigente' AND otorgado_por='00000000-0000-0000-0000-000000000001' FROM public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1,9001,'+51944400001','AUTORIZACION QA SINTETICA',now()-interval '1 minute',now()+interval '2 hours')),'QA granted without commercial consent');
SELECT public.t_assert((SELECT count(*)=0 FROM public.consentimientos_promocionales WHERE cliente_id='f1000000-0000-0000-0000-000000000001'),'QA creates no commercial consent');
SELECT public.t_assert((SELECT count(*)=1 FROM public.consentimientos_promocionales WHERE cliente_id='f1000000-0000-0000-0000-000000000002' AND estado='otorgado'),'preexisting commercial consent preserved');
SELECT public.t_assert((SELECT value::jsonb->>'campana_id'='60000000-0000-0000-0000-000000000001' AND (value::jsonb->>'kommo_contact_id')::bigint=9001 FROM public.app_internal_config WHERE key='campanas_qa_alcance'),'private QA scope matches campaign and contact');
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000002',1,9002,'+51944400002','OTRA QA',now(),now()+interval '1 hour') $q$,'only one active QA authorization');
SELECT public.t_assert(public._v5_motivo_destinatario('f1000000-0000-0000-0000-000000000001',9001,'+51944400001',NULL,ARRAY['vip'])='consentimiento','QA does not enable a normal commercial recipient');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000001',1,'en_revision');
SELECT public.t_reject($q$ SELECT public.preparar_destinatarios_v5('60000000-0000-0000-0000-000000000001',1,ARRAY['f1000000-0000-0000-0000-000000000001'::uuid,'f1000000-0000-0000-0000-000000000002'::uuid]) $q$,'QA campaign cannot mix recipients');
SELECT public.t_assert(public.preparar_destinatarios_v5('60000000-0000-0000-0000-000000000001',1,ARRAY['f1000000-0000-0000-0000-000000000001'::uuid])=1,'exclusive QA recipient prepared');
SELECT public.t_assert((SELECT qa_autorizacion_id IS NOT NULL AND consentimiento_id IS NULL FROM public.campana_destinatarios WHERE campana_id='60000000-0000-0000-0000-000000000001'),'queue stores QA link, not commercial consent');
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1,9001,'+51944400001','OTRA EVIDENCIA',now(),now()+interval '1 hour') $q$,'QA cannot be replaced after audience preparation');
SELECT public.aprobar_campana_v5('60000000-0000-0000-0000-000000000001',1,145739,'huella-qa');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000001',1,'programada',now()+interval '1 hour');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000001',1,'en_ejecucion');
CREATE TEMP TABLE qa1 AS SELECT * FROM public.reclamar_destinatarios_v5('60000000-0000-0000-0000-000000000001',1);
SELECT public.t_assert((SELECT count(*)=1 AND bool_and(intentos=1) FROM qa1),'single QA claim');
SELECT public.t_assert(public.confirmar_antes_de_envio_v5((SELECT id FROM qa1),(SELECT claim_token FROM qa1)),'first pre-send confirmation consumes QA');
SELECT public.t_assert((SELECT estado='consumida' AND consumido_at IS NOT NULL FROM public.campana_qa_autorizaciones WHERE campana_id='60000000-0000-0000-0000-000000000001'),'QA consumed before external call');
SELECT public.t_assert(NOT EXISTS(SELECT 1 FROM public.app_internal_config WHERE key='campanas_qa_alcance'),'private scope removed on consumption');
SELECT public.t_assert(NOT public.confirmar_antes_de_envio_v5((SELECT id FROM qa1),(SELECT claim_token FROM qa1)),'second confirmation cannot repeat external call');
SELECT public.registrar_resultado_v5((SELECT id FROM qa1),(SELECT claim_token FROM qa1),'incierto','{"codigo":"TIMEOUT"}');
SELECT public.t_assert((SELECT estado='incierto' FROM public.campana_destinatarios WHERE id=(SELECT id FROM qa1)),'uncertain result stored');
SELECT public.t_assert((SELECT estado='consumida' AND resultado='incierto' FROM public.campana_qa_autorizaciones WHERE campana_id='60000000-0000-0000-0000-000000000001'),'uncertain result leaves QA consumed');
SELECT public.t_assert((SELECT count(*)=0 FROM public.reclamar_destinatarios_v5('60000000-0000-0000-0000-000000000001',1)),'uncertain QA is never retried');
SELECT public.t_reject($q$ SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1,9001,'+51944400001','REINTENTO',now(),now()+interval '1 hour') $q$,'consumed QA cannot be replaced for same revision');

-- Vencimiento calculado sin cron: la autorización expirada no habilita audiencia.
SELECT public.guardar_campana_v5('60000000-0000-0000-0000-000000000003',public.t_draft(),NULL);
INSERT INTO public.campana_qa_autorizaciones(cliente_id,campana_id,campana_revision,kommo_contact_id,telefono,evidencia,otorgado_por,otorgado_at,expira_at)
 VALUES('f1000000-0000-0000-0000-000000000005','60000000-0000-0000-0000-000000000003',1,9005,'+51944400005','QA VENCIDA SINTETICA','00000000-0000-0000-0000-000000000001',now()-interval '2 hours',now()-interval '1 hour');
SELECT public.t_assert((SELECT estado_actual='vencida' FROM public.listar_autorizaciones_qa_v5('f1000000-0000-0000-0000-000000000005') WHERE campana_id='60000000-0000-0000-0000-000000000003'),'expiry appears automatically without cron');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000003',1,'en_revision');
SELECT public.t_assert(public.preparar_destinatarios_v5('60000000-0000-0000-0000-000000000003',1,ARRAY['f1000000-0000-0000-0000-000000000005'::uuid])=0,'expired QA enables nobody');
SELECT public.t_assert((SELECT estado='excluido' AND motivo='qa_vencida' FROM public.campana_destinatarios WHERE campana_id='60000000-0000-0000-0000-000000000003'),'expired QA exclusion recorded');

-- Versión exacta, cambio de teléfono y revocación.
SELECT public.guardar_campana_v5('60000000-0000-0000-0000-000000000004',public.t_draft(),NULL);
SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000005','60000000-0000-0000-0000-000000000004',1,9005,'+51944400005','QA CAMBIO DATOS',now(),now()+interval '2 hours');
SELECT public.t_assert(public._v5_motivo_qa((SELECT id FROM public.campana_qa_autorizaciones WHERE campana_id='60000000-0000-0000-0000-000000000004'),'60000000-0000-0000-0000-000000000004',2,'f1000000-0000-0000-0000-000000000005',9005,'+51944400005')='qa_vinculo_cambio','campaign version change invalidates QA');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000004',1,'en_revision');
SELECT public.preparar_destinatarios_v5('60000000-0000-0000-0000-000000000004',1,ARRAY['f1000000-0000-0000-0000-000000000005'::uuid]);
SELECT public.aprobar_campana_v5('60000000-0000-0000-0000-000000000004',1,145739,'huella-qa');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000004',1,'programada',now()+interval '1 hour');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000004',1,'en_ejecucion');
UPDATE public.clientes SET telefono='+51944499999' WHERE id='f1000000-0000-0000-0000-000000000005';
SELECT public.t_assert((SELECT count(*)=0 FROM public.reclamar_destinatarios_v5('60000000-0000-0000-0000-000000000004',1)),'phone change blocks QA claim');
SELECT public.t_assert((SELECT motivo='telefono_cambio' FROM public.campana_destinatarios WHERE campana_id='60000000-0000-0000-0000-000000000004'),'phone change exclusion recorded');
SELECT public.t_assert((SELECT estado='revocada' FROM public.revocar_autorizacion_qa_v5((SELECT id FROM public.campana_qa_autorizaciones WHERE campana_id='60000000-0000-0000-0000-000000000004'),'CIERRE QA CAMBIO TELEFONO')),'active QA can be revoked');
SELECT public.t_assert(NOT EXISTS(SELECT 1 FROM public.app_internal_config WHERE key='campanas_qa_alcance'),'revocation closes private scope');
SELECT public.t_reject($q$ SELECT public.revocar_autorizacion_qa_v5((SELECT id FROM public.campana_qa_autorizaciones WHERE campana_id='60000000-0000-0000-0000-000000000004'),'OTRA REVOCACION') $q$,'revoked QA cannot be consumed or revoked again');

-- Otra autorización revocada antes de preparar: no habilita comunicaciones posteriores.
UPDATE public.clientes SET telefono='+51944400005' WHERE id='f1000000-0000-0000-0000-000000000005';
SELECT public.guardar_campana_v5('60000000-0000-0000-0000-000000000007',public.t_draft(),NULL);
SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000005','60000000-0000-0000-0000-000000000007',1,9005,'+51944400005','QA REVOCABLE',now(),now()+interval '1 hour');
SELECT public.revocar_autorizacion_qa_v5((SELECT id FROM public.campana_qa_autorizaciones WHERE campana_id='60000000-0000-0000-0000-000000000007'),'REVOCACION ADMINISTRATIVA');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000007',1,'en_revision');
SELECT public.t_assert(public.preparar_destinatarios_v5('60000000-0000-0000-0000-000000000007',1,ARRAY['f1000000-0000-0000-0000-000000000005'::uuid])=0,'revoked QA enables nobody');
SELECT public.t_assert((SELECT motivo='qa_revocada' FROM public.campana_destinatarios WHERE campana_id='60000000-0000-0000-0000-000000000007'),'revocation reason preserved');

-- Concurrencia: la fila reclamada se confirma desde dos sesiones en run.sh.
SELECT public.guardar_campana_v5('60000000-0000-0000-0000-000000000005',public.t_draft(),NULL);
SELECT public.registrar_autorizacion_qa_v5('f1000000-0000-0000-0000-000000000006','60000000-0000-0000-0000-000000000005',1,9006,'+51944400006','QA CONCURRENTE',now(),now()+interval '1 hour');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000005',1,'en_revision');
SELECT public.preparar_destinatarios_v5('60000000-0000-0000-0000-000000000005',1,ARRAY['f1000000-0000-0000-0000-000000000006'::uuid]);
SELECT public.aprobar_campana_v5('60000000-0000-0000-0000-000000000005',1,145739,'huella-qa');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000005',1,'programada',now()+interval '1 hour');
SELECT public.transicion_campana_v5('60000000-0000-0000-0000-000000000005',1,'en_ejecucion');
CREATE TABLE public.t_qa_token AS SELECT id,claim_token FROM public.reclamar_destinatarios_v5('60000000-0000-0000-0000-000000000005',1);
CREATE TABLE public.t_qa_confirm(worker text,resultado boolean);
