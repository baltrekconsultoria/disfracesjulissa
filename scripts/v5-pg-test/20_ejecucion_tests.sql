SET test.uid='00000000-0000-0000-0000-000000000001';
-- Synthetic clients: A,B ok; C revoked later; D no consent; E shares phone with F; G excluded.
INSERT INTO public.clientes(id,activo,telefono,kommo_contact_id) VALUES
 ('a0000000-0000-0000-0000-00000000000a',true,'+51900000001',1001),('a0000000-0000-0000-0000-00000000000b',true,'+51900000002',1002),
 ('a0000000-0000-0000-0000-00000000000c',true,'+51900000003',1003),('a0000000-0000-0000-0000-00000000000d',true,'+51900000004',1004),
 ('a0000000-0000-0000-0000-00000000000e',true,'+51900000005',1005),('a0000000-0000-0000-0000-00000000000f',true,'+51900000005',1006),
 ('a0000000-0000-0000-0000-000000000010',true,'+51900000007',1007),('a0000000-0000-0000-0000-000000000011',true,'+51900000008',NULL);
INSERT INTO public.t_categoria SELECT id,'vip' FROM public.clientes WHERE id::text LIKE 'a%';
UPDATE public.t_categoria SET categoria='excluido' WHERE cliente_id='a0000000-0000-0000-0000-000000000010';
SELECT public.registrar_consentimiento_v5(id,NULL,'otorgado',telefono,'FORMULARIO','EVIDENCIA SINTETICA','V1',now()-interval '1 hour')
 FROM public.clientes WHERE id::text LIKE 'a%' AND id<>'a0000000-0000-0000-0000-00000000000d' AND kommo_contact_id IS NOT NULL;
SELECT public.guardar_campana_v5('30000000-0000-0000-0000-000000000001',public.t_draft(),NULL);
SELECT public.t_reject($q$ SELECT public.aprobar_campana_v5('30000000-0000-0000-0000-000000000001',1,1,'huella123') $q$,'approve requires review');
SELECT public.transicion_campana_v5('30000000-0000-0000-0000-000000000001',1,'en_revision');
SELECT public.t_assert(public.preparar_destinatarios_v5('30000000-0000-0000-0000-000000000001',1,(SELECT array_agg(id) FROM public.clientes WHERE id::text LIKE 'a%'))=3,'only A,B,C prepared');
SELECT public.t_assert((SELECT string_agg(motivo,',' ORDER BY cliente_id) FROM public.campana_destinatarios WHERE estado='excluido')='consentimiento,duplicado_telefono,duplicado_telefono,clasificacion,identidad','exclusion reasons (no consent, shared phone, excluded, no CRM)');
SELECT public.t_reject($q$ SELECT public.preparar_destinatarios_v5('30000000-0000-0000-0000-000000000001',1,ARRAY['a0000000-0000-0000-0000-00000000000a'::uuid]) $q$,'audience prepared once per revision');
SELECT public.t_reject($q$ SELECT public.aprobar_campana_v5('30000000-0000-0000-0000-000000000001',1,NULL,'') $q$,'approved template mandatory');
SELECT public.aprobar_campana_v5('30000000-0000-0000-0000-000000000001',1,141989,'huella-plantilla');
SELECT public.t_assert((SELECT estado='aprobada' AND revision=1 FROM public.campanas WHERE id='30000000-0000-0000-0000-000000000001'),'approved bound to revision 1');
SELECT public.t_reject($q$ SELECT public.transicion_campana_v5('30000000-0000-0000-0000-000000000001',1,'programada',now()-interval '1 day') $q$,'past schedule rejected');
SELECT public.transicion_campana_v5('30000000-0000-0000-0000-000000000001',1,'programada',now()+interval '1 day');
SELECT public.t_reject($q$ SELECT public.transicion_campana_v5('30000000-0000-0000-0000-000000000001',1,'en_ejecucion') $q$,'execution blocked without global switch');
-- Edit after approval voids approval.
SELECT public.transicion_campana_v5('30000000-0000-0000-0000-000000000001',1,'aprobada');
SELECT public.guardar_campana_v5('30000000-0000-0000-0000-000000000002',public.t_draft(),NULL);
SELECT public.guardar_campana_v5('30000000-0000-0000-0000-000000000002',public.t_draft() || '{"objetivo":"OTRO"}',1);
SELECT public.t_assert(public._v5_aprobacion_vigente('30000000-0000-0000-0000-000000000002') IS NULL,'no approval for unapproved campaign');
-- Clone first campaign scenario: edit approved campaign 1 -> borrador rev 3, approval void.
CREATE TEMP TABLE snap AS SELECT contenido FROM public.campanas WHERE id='30000000-0000-0000-0000-000000000001';
SELECT public.guardar_campana_v5('30000000-0000-0000-0000-000000000001',(SELECT contenido || '{"mensaje":"CAMBIO"}' FROM snap),1);
SELECT public.t_assert((SELECT estado='borrador' AND revision=2 FROM public.campanas WHERE id='30000000-0000-0000-0000-000000000001') AND public._v5_aprobacion_vigente('30000000-0000-0000-0000-000000000001') IS NULL,'relevant edit invalidates approval');
SELECT public.t_reject($q$ SELECT public.transicion_campana_v5('30000000-0000-0000-0000-000000000001',2,'programada',now()+interval '1 day') $q$,'cannot schedule without valid approval');
-- Re-approve revision 4 for execution tests.
SELECT public.transicion_campana_v5('30000000-0000-0000-0000-000000000001',2,'en_revision');
SELECT public.preparar_destinatarios_v5('30000000-0000-0000-0000-000000000001',2,(SELECT array_agg(id) FROM public.clientes WHERE id::text LIKE 'a%'));
SELECT public.aprobar_campana_v5('30000000-0000-0000-0000-000000000001',2,141989,'huella-plantilla');
SELECT public.transicion_campana_v5('30000000-0000-0000-0000-000000000001',2,'programada',now()+interval '1 hour');
SELECT public.t_assert((SELECT count(*)=0 FROM public.reclamar_destinatarios_v5('30000000-0000-0000-0000-000000000001',10)),'claim returns nothing while disabled');
-- Synthetic switch ON only inside isolated PostgreSQL.
INSERT INTO public.app_internal_config VALUES('campanas_envio_habilitado','true');
SELECT public.transicion_campana_v5('30000000-0000-0000-0000-000000000001',2,'en_ejecucion');
-- Revoke C before sending.
SELECT public.registrar_consentimiento_v5('a0000000-0000-0000-0000-00000000000c',1,'revocado','+51900000003','FORMULARIO','REVOCACION SINTETICA','V1',now());
-- Phone of B changes after preparation.
UPDATE public.clientes SET telefono='+51911119999' WHERE id='a0000000-0000-0000-0000-00000000000b';
CREATE TEMP TABLE c1 AS SELECT * FROM public.reclamar_destinatarios_v5('30000000-0000-0000-0000-000000000001',10);
SELECT public.t_assert((SELECT count(*)=1 AND bool_and(cliente_id='a0000000-0000-0000-0000-00000000000a') FROM c1),'only A claimed');
SELECT public.t_assert((SELECT motivo FROM public.campana_destinatarios WHERE campana_revision=2 AND cliente_id='a0000000-0000-0000-0000-00000000000c')='revocado','revoked before send excluded');
SELECT public.t_assert((SELECT motivo FROM public.campana_destinatarios WHERE campana_revision=2 AND cliente_id='a0000000-0000-0000-0000-00000000000b')='telefono_cambio','phone change excluded');
SELECT public.t_assert((SELECT count(*)=0 FROM public.reclamar_destinatarios_v5('30000000-0000-0000-0000-000000000001',10)),'second claim gets nothing (no duplicates)');
SELECT public.t_assert(NOT public.registrar_resultado_v5((SELECT id FROM c1),gen_random_uuid(),'solicitud_aceptada','{}'),'wrong token fenced');
SELECT public.t_assert(public.confirmar_antes_de_envio_v5((SELECT id FROM c1),(SELECT claim_token FROM c1)),'pre-send confirmation ok');
SELECT public.registrar_resultado_v5((SELECT id FROM c1),(SELECT claim_token FROM c1),'solicitud_aceptada','{"http":202}');
SELECT public.t_assert((SELECT estado='solicitud_aceptada' FROM public.campana_destinatarios WHERE id=(SELECT id FROM c1)),'202 stored as accepted, not delivered');
SELECT public.t_assert(NOT public.registrar_resultado_v5((SELECT id FROM c1),(SELECT claim_token FROM c1),'error_definitivo','{}'),'result cannot be rewritten');
SET ROLE authenticated;
SELECT public.t_reject($q$ SELECT * FROM public.campana_destinatarios $q$,'queue private to authenticated');
SELECT public.t_reject($q$ SELECT public.reclamar_destinatarios_v5('30000000-0000-0000-0000-000000000001',1) $q$,'claim service-only');
RESET ROLE;
SET test.uid='00000000-0000-0000-0000-000000000002';
SELECT public.t_reject($q$ SELECT * FROM public.indicadores_campana_v5('30000000-0000-0000-0000-000000000001') $q$,'non-admin indicators rejected');
SET test.uid='00000000-0000-0000-0000-000000000001';
SELECT public.t_assert((SELECT string_agg(estado||'='||total,',' ORDER BY estado) FROM public.indicadores_campana_v5('30000000-0000-0000-0000-000000000001'))='excluido=7,solicitud_aceptada=1','indicators by state');
-- Promotion that contracts cannot use (inactive) or that changed version blocks approval.
INSERT INTO public.promociones(id,activo,version) VALUES('50000000-0000-0000-0000-000000000001',false,1);
SELECT public.guardar_campana_v5('30000000-0000-0000-0000-000000000005',public.t_draft() || '{"promocion":{"id":"50000000-0000-0000-0000-000000000001","version":1}}',NULL);
SELECT public.transicion_campana_v5('30000000-0000-0000-0000-000000000005',1,'en_revision');
SELECT public.preparar_destinatarios_v5('30000000-0000-0000-0000-000000000005',1,ARRAY['a0000000-0000-0000-0000-00000000000a'::uuid]);
SELECT public.t_reject($q$ SELECT public.aprobar_campana_v5('30000000-0000-0000-0000-000000000005',1,141989,'huella-plantilla') $q$,'inactive promotion blocks approval');
UPDATE public.promociones SET activo=true,version=2;
SELECT public.t_reject($q$ SELECT public.aprobar_campana_v5('30000000-0000-0000-0000-000000000005',1,141989,'huella-plantilla') $q$,'modified promotion version blocks approval');
UPDATE public.promociones SET version=1,vigencia_fin=current_date-1;
SELECT public.t_reject($q$ SELECT public.aprobar_campana_v5('30000000-0000-0000-0000-000000000005',1,141989,'huella-plantilla') $q$,'expired promotion blocks approval');
