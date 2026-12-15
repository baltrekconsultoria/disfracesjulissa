\set ON_ERROR_STOP 1
\set ST '''00000000-0000-0000-0000-000000000002'''
\set AD '''00000000-0000-0000-0000-000000000001'''
-- 0. Instalación: nada se concede por instalar.
SELECT public.t_assert((SELECT count(*)=0 FROM public.consentimiento_contrato_aceptaciones) AND (SELECT count(*)=0 FROM public.consentimientos_promocionales WHERE cliente_id IN (SELECT public.t_cid(g) FROM generate_series(1,40) g)),'installing grants no consent to any existing client');
SELECT public.t_assert((SELECT texto_sha256=encode(sha256(convert_to(texto,'UTF8')),'hex') AND texto LIKE 'Autorizo voluntariamente a Disfraces Julissa%respondiendo BAJA.' FROM public.consentimiento_textos WHERE version='CONTRATO-WHATSAPP-V1'),'authorization text V1 stored with its fingerprint');

-- 1. Rechazo: firma sin casilla = la app no llama; firmar no crea consentimiento.
SELECT public.t_contrato('C-001',public.t_cid(1),:ST,interval '1 minute');
SELECT public.t_assert(public.t_cons(1)=0 AND public.t_acep()=0,'signing without ticking the box records nothing (never inferred from the signature)');

-- 2. Abandono: casilla marcada pero firma no completada.
SELECT public.t_contrato('C-002',public.t_cid(2),NULL,interval '0');
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000002','C-002')$$,'abandoned signature is rejected','FIRMA_PENDIENTE');
SELECT public.t_assert(public.t_cons(2)=0 AND public.t_acep()=0,'abandoned signature writes nothing');

-- 3. Quién puede registrar.
SELECT public.t_reject($$SELECT public.t_reg('','C-001')$$,'no session is rejected','No autorizado');
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000003','C-001')$$,'inactive staff is rejected','No autorizado');
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000001','C-001')$$,'another user cannot register for a signature they did not take','FIRMA_DE_OTRO_USUARIO');
SELECT public.t_reject($$SET LOCAL ROLE anon; SELECT public.registrar_consentimiento_contrato_v5('C-001','CONTRATO-WHATSAPP-V1','x')$$,'anonymous role cannot execute','permission denied');
SELECT public.t_reject($$SELECT public.t_como('00000000-0000-0000-0000-000000000002','SELECT count(*) FROM public.consentimiento_contrato_aceptaciones')$$,'staff cannot read the evidence table directly','permission denied');
SELECT public.t_reject($$SELECT public.t_como('00000000-0000-0000-0000-000000000002','INSERT INTO public.consentimiento_textos VALUES(''X'',''texto inventado de mas de veinte caracteres'',''x'') RETURNING version')$$,'staff cannot add authorization texts','permission denied');

-- 4. Texto y versión exactos.
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000002','C-001','CONTRATO-WHATSAPP-V9')$$,'unknown text version is rejected','TEXTO_NO_RECONOCIDO');
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000002','C-001','CONTRATO-WHATSAPP-V1','Autorizo todo.')$$,'altered text is rejected','TEXTO_NO_RECONOCIDO');
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000002','C-001','QA-PRUEBA-UNICA')$$,'the QA-only authorization version cannot be used','TEXTO_NO_RECONOCIDO');
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000002','NO-EXISTE')$$,'unknown contract is rejected','CONTRATO_INEXISTENTE');
SELECT public.t_assert(public.t_cons(1)=0 AND public.t_acep()=0,'every rejection left no record');

-- 5. Aceptación: casilla marcada + firma completada.
CREATE TABLE public.t_r AS SELECT public.t_reg(:ST,'C-001') r;
SELECT public.t_assert((SELECT r->>'resultado'='registrado' AND r->>'repetido'='false' FROM public.t_r),'ticked box + completed signature registers the consent');
SELECT public.t_assert((SELECT k.estado='otorgado' AND k.revision=1 AND k.telefono=public.t_tel(1) AND k.origen='ACEPTACIÓN DE CONTRATO DIGITAL' AND k.texto_version='CONTRATO-WHATSAPP-V1'
 AND k.canal='whatsapp' AND k.registrado_por=:ST::uuid AND k.evidencia LIKE 'CONTRATO N° C-001 · FIRMA DE ACEPTACIÓN %CASILLA OPCIONAL MARCADA POR EL CLIENTE · REF. '||a.id
 AND k.ocurrido_at<=now() FROM public.consentimientos_promocionales k JOIN public.consentimiento_contrato_aceptaciones a ON a.consentimiento_id=k.id WHERE k.cliente_id=public.t_cid(1)),
 'consent keeps client, exact phone, time, origin, contract and acceptance reference, text version');
SELECT public.t_assert((SELECT a.numero_contrato='C-001' AND a.cliente_id=public.t_cid(1) AND a.telefono=public.t_tel(1) AND a.firma_por=:ST::uuid AND a.firma_at<=now()
 AND a.texto=(SELECT texto FROM public.consentimiento_textos WHERE version=a.texto_version) AND a.texto_sha256=encode(sha256(convert_to(a.texto,'UTF8')),'hex')
 FROM public.consentimiento_contrato_aceptaciones a WHERE a.numero_contrato='C-001'),'acceptance evidence stores the exact text, its fingerprint, the signature time and who took it');
-- Mismo mecanismo que usan V3 y V5: la elegibilidad de campañas deja de excluir por consentimiento.
SELECT public.t_assert(coalesce(public._v5_motivo_destinatario(public.t_cid(1),NULL,NULL,NULL,ARRAY[]::text[]),'ok') NOT IN ('consentimiento','revocado','baja','telefono'),'V5 eligibility reads the new consent through the shared history');
SELECT public.t_assert(public._v5_motivo_destinatario(public.t_cid(3),NULL,NULL,NULL,ARRAY[]::text[])='consentimiento','a client who never ticked the box stays excluded');
SELECT public.t_assert((SELECT count(*)=1 FROM public.t_como(:AD,'SELECT count(*) FROM public.listar_consentimientos_v5('''||public.t_cid(1)||''')') x WHERE x='1'),'the commercial file lists it through the existing admin history');

-- 6. Idempotencia: reintento, recarga, firma repetida.
SELECT public.t_assert((SELECT public.t_reg(:ST,'C-001')->>'repetido'='true') AND (SELECT public.t_reg(:ST,'C-001')->>'id'=(SELECT r->>'id' FROM public.t_r)),'retry returns the same record');
SELECT public.t_assert(public.t_cons(1)=1 AND public.t_acep()=1,'retries create no duplicate consent or acceptance');
UPDATE public.alquileres SET firma_cliente_at=now(),firma_cliente='data:image/png;base64,OTRA' WHERE numero_contrato='C-001';
SELECT public.t_assert((SELECT public.t_reg(:ST,'C-001')->>'repetido'='true') AND public.t_cons(1)=1,'a repeated signature on the same contract creates no duplicate');

-- 7. Cliente existente con autorización vigente: otro contrato no duplica el historial.
SELECT public.t_contrato('C-003',public.t_cid(1),:ST,interval '2 minutes');
SELECT public.t_assert((SELECT x->>'resultado'='ya_vigente' AND x->>'consentimiento_id'=(SELECT r->>'consentimiento_id' FROM public.t_r) FROM (SELECT public.t_reg(:ST,'C-003') x) s),'a second contract links to the consent in force');
SELECT public.t_assert(public.t_cons(1)=1 AND public.t_acep()=2,'second contract: evidence kept, history not duplicated');
-- Casilla sin marcar en un contrato posterior: no revoca.
SELECT public.t_contrato('C-004',public.t_cid(1),:ST,interval '1 minute');
SELECT public.t_assert((SELECT estado='otorgado' FROM public.consentimientos_promocionales WHERE cliente_id=public.t_cid(1) ORDER BY revision DESC LIMIT 1) AND public.t_cons(1)=1,'an unticked box on a later contract does not revoke the consent in force');

-- 8. Clientes históricos: firmas antiguas no se pueden convertir en consentimiento.
SELECT public.t_contrato('C-005',public.t_cid(5),:ST,interval '31 minutes');
SELECT public.t_contrato('C-006',public.t_cid(6),:ST,interval '400 days');
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000002','C-005')$$,'a signature older than the window is rejected','FUERA_DE_PLAZO');
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000002','C-006')$$,'a historical contract is rejected','FUERA_DE_PLAZO');
SELECT public.t_contrato('C-007',public.t_cid(7),:ST,interval '-10 minutes');
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000002','C-007')$$,'a signature dated in the future is rejected','FUERA_DE_PLAZO');
SELECT public.t_assert(public.t_cons(5)+public.t_cons(6)+public.t_cons(7)=0,'historical clients receive nothing');

-- 9. Cambio de teléfono.
SELECT public.t_contrato('C-008',public.t_cid(8),:ST,interval '1 minute');
UPDATE public.clientes SET telefono='+51910099008' WHERE id=public.t_cid(8);
SELECT public.t_assert((SELECT public.t_reg(:ST,'C-008')->>'resultado'='telefono_cambio') AND public.t_cons(8)=0,'phone changed after the signature: no consent for a number the contract did not show');
-- Autorización de un teléfono anterior no se reutiliza: contrato nuevo con número nuevo crea una autorización nueva.
SELECT public.t_contrato('C-009',public.t_cid(9),:ST,interval '1 minute');
SELECT public.t_assert(public.t_reg(:ST,'C-009')->>'resultado'='registrado','client 9 authorizes the first number');
UPDATE public.clientes SET telefono='+51910099009' WHERE id=public.t_cid(9);
SELECT public.t_assert(public._v5_motivo_destinatario(public.t_cid(9),NULL,NULL,NULL,ARRAY[]::text[])='consentimiento','the old authorization does not cover the new number');
SELECT public.t_contrato('C-010',public.t_cid(9),:ST,interval '1 minute');
SELECT public.t_assert(public.t_reg(:ST,'C-010')->>'resultado'='registrado','new contract with the new number registers a new authorization');
SELECT public.t_assert((SELECT array_agg(telefono ORDER BY revision)=ARRAY[public.t_tel(9),'+51910099009'] AND count(*)=2 FROM public.consentimientos_promocionales WHERE cliente_id=public.t_cid(9)),'history keeps both numbers; nothing overwritten');
-- Formato histórico equivalente (9 dígitos) se guarda en formato internacional exacto.
UPDATE public.clientes SET telefono='910000011' WHERE id=public.t_cid(11);
SELECT public.t_contrato('C-011',public.t_cid(11),:ST,interval '1 minute');
SELECT public.t_assert((SELECT x->>'resultado'='registrado' AND x->>'telefono'='+51910000011' FROM (SELECT public.t_reg(:ST,'C-011') x) s),'historical phone format is stored canonically');
UPDATE public.clientes SET telefono='4251234' WHERE id=public.t_cid(12);
SELECT public.t_contrato('C-012',public.t_cid(12),:ST,interval '1 minute');
SELECT public.t_assert((SELECT public.t_reg(:ST,'C-012')->>'resultado'='telefono_invalido') AND public.t_cons(12)=0,'invalid phone: evidence kept, no consent');

-- 10. Revocación.
SELECT public.t_contrato('C-013',public.t_cid(13),:ST,interval '1 minute');
SELECT public.t_assert(public.t_reg(:ST,'C-013')->>'resultado'='registrado','client 13 authorizes');
SELECT public.t_como(:AD,'SELECT (public.registrar_consentimiento_v5('''||public.t_cid(13)||''',1,''revocado'','''||public.t_tel(13)||''',''SOLICITUD EN TIENDA'',''EVIDENCIA SINTETICA'',''V1'',now())).revision');
SELECT public.t_assert(public._v5_motivo_destinatario(public.t_cid(13),NULL,NULL,NULL,ARRAY[]::text[])='revocado','administrative revocation is respected');
SELECT public.t_assert((SELECT public.t_reg(:ST,'C-013')->>'repetido'='true') AND public.t_cons(13)=2,'the already-registered contract cannot re-grant after a revocation');
SELECT public.t_contrato('C-014',public.t_cid(13),:ST,interval '1 minute');
SELECT public.t_assert(public._v5_motivo_destinatario(public.t_cid(13),NULL,NULL,NULL,ARRAY[]::text[])='revocado','signing a new contract without ticking keeps the revocation');
SELECT public.t_assert(public.t_reg(:ST,'C-014')->>'resultado'='registrado','a new explicit authorization on a new signed contract is registered after a revocation');
SELECT public.t_assert((SELECT array_agg(estado ORDER BY revision)=ARRAY['otorgado','revocado','otorgado'] FROM public.consentimientos_promocionales WHERE cliente_id=public.t_cid(13)),'history is append-only: grant, revocation, new grant');

-- 11. BAJA.
SELECT public.t_contrato('C-015',public.t_cid(15),:ST,interval '1 minute');
SELECT public.t_assert(public.t_reg(:ST,'C-015')->>'resultado'='registrado','client 15 authorizes');
SELECT public.t_como(:AD,'SELECT (public.registrar_baja_administrativa_v5(''MSG-SINT-15'','''||public.t_tel(15)||''',NULL,now(),''EL CLIENTE RESPONDIO BAJA''))::text');
SELECT public.t_assert(public._v5_motivo_destinatario(public.t_cid(15),NULL,NULL,NULL,ARRAY[]::text[])='baja','BAJA blocks the number');
SELECT public.t_contrato('C-016',public.t_cid(15),:ST,interval '1 minute');
CREATE TABLE public.t_b AS SELECT public.t_cons(15) n;
SELECT public.t_assert((SELECT x->>'resultado'='bloqueado_baja' AND x->>'consentimiento_id' IS NULL FROM (SELECT public.t_reg(:ST,'C-016') x) s),'ticking the box never lifts a BAJA');
SELECT public.t_assert(public.t_cons(15)=(SELECT n FROM public.t_b) AND public._v5_motivo_destinatario(public.t_cid(15),NULL,NULL,NULL,ARRAY[]::text[])='baja' AND (SELECT count(*)=1 FROM public.consentimiento_bajas_v5 WHERE mensaje_id='MSG-SINT-15'),'after the attempt: no new consent, BAJA intact, still blocked');
-- BAJA de un número compartido bloquea a la otra ficha.
UPDATE public.clientes SET telefono=public.t_tel(15) WHERE id=public.t_cid(16);
SELECT public.t_contrato('C-017',public.t_cid(16),:ST,interval '1 minute');
SELECT public.t_assert((SELECT public.t_reg(:ST,'C-017')->>'resultado'='bloqueado_baja') AND public.t_cons(16)=0,'BAJA of a shared number blocks every file using it');

-- 12. Otras protecciones.
UPDATE public.clientes SET acepta_datos_personales=false WHERE id=public.t_cid(18);
SELECT public.t_contrato('C-018',public.t_cid(18),:ST,interval '1 minute');
SELECT public.t_assert((SELECT public.t_reg(:ST,'C-018')->>'resultado'='datos_no_autorizados') AND public.t_cons(18)=0,'clause 6 answered NO is respected');
UPDATE public.clientes SET activo=false WHERE id=public.t_cid(19);
SELECT public.t_contrato('C-019',public.t_cid(19),:ST,interval '1 minute');
SELECT public.t_assert((SELECT public.t_reg(:ST,'C-019')->>'resultado'='cliente_archivado') AND public.t_cons(19)=0,'archived client gets no consent');
SELECT public.t_contrato('C-020',public.t_cid(20),:ST,interval '1 minute','anulado');
SELECT public.t_reject($$SELECT public.t_reg('00000000-0000-0000-0000-000000000002','C-020')$$,'cancelled contract is rejected','CONTRATO_ANULADO');
SELECT public.t_reject($$UPDATE public.consentimiento_contrato_aceptaciones SET resultado='registrado'$$,'acceptance evidence cannot be edited','Historial inmutable');
SELECT public.t_reject($$DELETE FROM public.consentimiento_contrato_aceptaciones$$,'acceptance evidence cannot be deleted','Historial inmutable');
SELECT public.t_reject($$UPDATE public.consentimiento_textos SET texto=texto||' y mas cosas.'$$,'a stored text version cannot be changed','Historial inmutable');
SELECT public.t_reject($$SET LOCAL ROLE service_role; UPDATE public.consentimientos_promocionales SET estado='revocado'$$,'consent history stays immutable','Historial inmutable');

-- 13. Texto futuro: una nueva versión no altera lo aceptado antes.
INSERT INTO public.consentimiento_textos(version,texto,texto_sha256) SELECT 'CONTRATO-WHATSAPP-V2',t,encode(sha256(convert_to(t,'UTF8')),'hex') FROM (VALUES('Texto sintético de una versión futura de la autorización comercial.')) x(t);
SELECT public.t_contrato('C-021',public.t_cid(21),:ST,interval '1 minute');
SELECT public.t_assert(public.t_reg(:ST,'C-021','CONTRATO-WHATSAPP-V2','Texto sintético de una versión futura de la autorización comercial.')->>'texto_version'='CONTRATO-WHATSAPP-V2','a future version registers with its own text');
SELECT public.t_assert((SELECT texto LIKE 'Autorizo voluntariamente%' AND texto_version='CONTRATO-WHATSAPP-V1' FROM public.consentimiento_contrato_aceptaciones WHERE numero_contrato='C-001'),'earlier acceptances keep the text the client actually saw');

-- 14. Contratos con y sin promoción: mismo resultado.
SELECT public.t_contrato('C-022',public.t_cid(22),:ST,interval '1 minute','reservado',NULL);
SELECT public.t_contrato('C-023',public.t_cid(23),:ST,interval '1 minute','reservado',7);
SELECT public.t_assert(public.t_reg(:ST,'C-022')->>'resultado'='registrado' AND public.t_reg(:ST,'C-023')->>'resultado'='registrado','contracts with and without a promotion discount register alike');
SELECT public.t_assert((SELECT total=70 AND descuento=7 FROM public.alquileres WHERE numero_contrato='C-023') AND (SELECT descuento IS NULL FROM public.alquileres WHERE numero_contrato='C-022'),'contract amounts are untouched');
-- Contrato de varios disfraces con la firma en una sola fila (finalización de prereserva).
SELECT public.t_contrato('C-024',public.t_cid(24),:ST,interval '1 minute');
INSERT INTO public.alquileres(numero_contrato,cliente_id,estado,total) VALUES('C-024',public.t_cid(24),'reservado',50);
SELECT public.t_assert(public.t_reg(:ST,'C-024')->>'resultado'='registrado' AND public.t_cons(24)=1,'multi-costume contract registers once');

-- 15. Consultas: ficha (admin) y constancia para el PDF.
SELECT public.t_assert(public.t_como(:AD,'SELECT count(*) FROM public.listar_aceptaciones_contrato_v5('''||public.t_cid(1)||''')')='2','admin sees the acceptances of a client in the commercial file');
SELECT public.t_reject($$SELECT public.t_como('00000000-0000-0000-0000-000000000002','SELECT count(*) FROM public.listar_aceptaciones_contrato_v5('''||public.t_cid(1)||''')')$$,'non-admin staff cannot list acceptances','No autorizado');
SELECT public.t_assert(public.t_como(:ST,'SELECT public.constancia_consentimiento_contrato_v5(''C-001'')->>''texto_version''')='CONTRATO-WHATSAPP-V1','PDF note exists for a contract with an effective authorization');
SELECT public.t_assert(public.t_como(:ST,'SELECT public.constancia_consentimiento_contrato_v5(''C-016'')::text') IS NULL,'no PDF note when the box had no effect (BAJA)');
SELECT public.t_assert(public.t_como(:ST,'SELECT public.constancia_consentimiento_contrato_v5(''C-004'')::text') IS NULL AND public.t_como(:ST,'SELECT public.constancia_consentimiento_contrato_v5(''C-006'')::text') IS NULL,'no PDF note for unticked or historical contracts: existing PDFs unchanged');
SELECT public.t_reject($$SELECT public.t_como('','SELECT public.constancia_consentimiento_contrato_v5(''C-001'')::text')$$,'PDF note needs an active staff session','No autorizado');
