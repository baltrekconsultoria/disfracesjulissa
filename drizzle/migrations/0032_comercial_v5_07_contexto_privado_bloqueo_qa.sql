-- Corrective V5 only: private classification and durable one-request fencing.
-- No windows, QA grants, outbound requests or general switches are created/enabled.
CREATE TABLE public.campana_qa_procesamientos (
 id uuid PRIMARY KEY,
 ventana_id uuid NOT NULL UNIQUE REFERENCES public.campana_qa_ventanas(id),
 destinatario_id uuid NOT NULL REFERENCES public.campana_destinatarios(id),
 actor uuid NOT NULL,
 estado text NOT NULL CHECK(estado IN ('preparando','consumiendo','fallo_antes_consumo','consumido','aceptado','incierto','fallo_despues_consumo')),
 codigo text NOT NULL,
 creado_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 actualizado_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revisado_at timestamptz, revisado_por uuid, revision_motivo text,
 historial jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX campana_qa_procesamientos_dest_idx ON public.campana_qa_procesamientos(destinatario_id);
GRANT ALL ON public.campana_qa_procesamientos TO service_role;
REVOKE ALL ON public.campana_qa_procesamientos FROM public,anon,authenticated;
ALTER TABLE public.campana_qa_procesamientos ENABLE ROW LEVEL SECURITY;
-- Preserve the independently diagnosed incident; never change the existing QA/window/recipient.
INSERT INTO public.campana_qa_procesamientos(id,ventana_id,destinatario_id,actor,estado,codigo,creado_at,actualizado_at,historial)
SELECT '01a2691e-9b15-7bff-8ca6-ba549e97afe1',v.id,v.destinatario_id,v.responsable,'fallo_antes_consumo','SQL_42501',
 '2026-12-12T07:19:07.186Z','2026-12-12T07:19:07.364Z',
 '[{"fase":"fallo_antes_consumo","codigo":"SQL_42501","build":"49ab0232bc79","request_id":"01a2691e-9b15-7bff-8ca6-ba549e97afe1","origen":"DIAGNOSTICO_489C83A"}]'
FROM public.campana_qa_ventanas v JOIN public.campana_destinatarios d ON d.id=v.destinatario_id
WHERE v.id='bbacb9f5-c6b4-4e31-92d9-5379861204de' AND v.estado='revocada' AND v.consumida_at IS NULL
AND d.estado='pendiente' AND d.intentos=0 AND d.claim_token IS NULL AND d.solicitado_at IS NULL;


CREATE OR REPLACE FUNCTION public._v5_motivo_destinatario(p_cliente uuid,p_contacto bigint,p_telefono text,p_consentimiento uuid,p_segmentos text[])
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.clientes; k public.consentimientos_promocionales; cat text;
BEGIN
 SELECT * INTO c FROM public.clientes WHERE id=p_cliente;
 IF NOT FOUND OR NOT c.activo THEN RETURN 'archivado'; END IF;
 IF c.kommo_contact_id IS NULL THEN RETURN 'identidad'; END IF;
 IF p_contacto IS NOT NULL AND c.kommo_contact_id IS DISTINCT FROM p_contacto THEN RETURN 'contacto_cambio'; END IF;
 IF c.telefono IS NULL OR public._v5_normalizar_telefono(c.telefono) IS NULL THEN RETURN 'telefono'; END IF;
 IF p_telefono IS NOT NULL AND NOT public._v5_mismo_telefono(c.telefono,p_telefono) THEN RETURN 'telefono_cambio'; END IF;
 IF EXISTS(SELECT 1 FROM public.clientes o WHERE o.id<>c.id AND o.activo AND public._v5_mismo_telefono(o.telefono,c.telefono)) THEN RETURN 'duplicado_telefono'; END IF;
 IF EXISTS(SELECT 1 FROM public.clientes o WHERE o.id<>c.id AND o.activo AND o.kommo_contact_id=c.kommo_contact_id) THEN RETURN 'duplicado_contacto'; END IF;
 SELECT * INTO k FROM public.consentimientos_promocionales WHERE cliente_id=c.id ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN 'consentimiento'; END IF;
 IF k.estado='revocado' THEN RETURN 'revocado'; END IF;
 IF NOT public._v5_mismo_telefono(k.telefono,c.telefono) THEN RETURN 'consentimiento'; END IF;
 IF p_consentimiento IS NOT NULL AND k.id IS DISTINCT FROM p_consentimiento THEN RETURN 'consentimiento_cambio'; END IF;
 SELECT x.categoria INTO cat FROM public._clasificacion_comercial_base(current_date, ARRAY[c.id]) x;
 IF cat IS NULL OR cat IN ('excluido','revision','pendiente_revision') THEN RETURN 'clasificacion'; END IF;
 IF cardinality(p_segmentos)>0 AND NOT cat = ANY(p_segmentos) THEN RETURN 'segmento'; END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public._v5_motivo_qa(p_qa uuid,p_campana uuid,p_revision integer,p_cliente uuid,p_contacto bigint,p_telefono text)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.campana_qa_autorizaciones; c public.clientes; camp public.campanas; cat text;
BEGIN
 SELECT * INTO q FROM public.campana_qa_autorizaciones WHERE id=p_qa;
 IF NOT FOUND THEN RETURN 'qa_autorizacion'; END IF;
 IF q.estado='consumida' THEN RETURN 'qa_consumida'; END IF;
 IF q.estado='revocada' THEN RETURN 'qa_revocada'; END IF;
 IF q.otorgado_at>now() OR q.expira_at<=now() OR q.expira_at>q.otorgado_at+interval '48 hours' THEN RETURN 'qa_vencida'; END IF;
 IF q.campana_id<>p_campana OR q.campana_revision<>p_revision OR q.cliente_id<>p_cliente
  OR q.kommo_contact_id IS DISTINCT FROM p_contacto OR NOT public._v5_mismo_telefono(q.telefono,p_telefono) THEN RETURN 'qa_vinculo_cambio'; END IF;
 IF q.otorgado_por IS NULL OR length(btrim(q.evidencia))<5 THEN RETURN 'qa_evidencia'; END IF;
 IF EXISTS(SELECT 1 FROM public.consentimiento_bajas_v5 b WHERE public._v5_mismo_telefono(b.telefono,q.telefono)) THEN RETURN 'baja'; END IF;
 IF NOT public._v5_alcance_qa_valido(q.id) THEN RETURN 'qa_alcance'; END IF;
 SELECT * INTO c FROM public.clientes WHERE id=p_cliente;
 IF NOT FOUND OR NOT c.activo THEN RETURN 'archivado'; END IF;
 IF c.kommo_contact_id IS NULL OR c.kommo_contact_id IS DISTINCT FROM q.kommo_contact_id THEN RETURN 'contacto_cambio'; END IF;
 IF c.telefono IS NULL OR NOT public._v5_mismo_telefono(c.telefono,q.telefono) THEN RETURN 'telefono_cambio'; END IF;
 IF EXISTS(SELECT 1 FROM public.clientes o WHERE o.id<>c.id AND o.activo AND public._v5_mismo_telefono(o.telefono,c.telefono)) THEN RETURN 'duplicado_telefono'; END IF;
 IF EXISTS(SELECT 1 FROM public.clientes o WHERE o.id<>c.id AND o.activo AND o.kommo_contact_id=c.kommo_contact_id) THEN RETURN 'duplicado_contacto'; END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=p_campana;
 IF NOT FOUND OR camp.revision<>p_revision THEN RETURN 'qa_vinculo_cambio'; END IF;
 SELECT x.categoria INTO cat FROM public._clasificacion_comercial_base(current_date,ARRAY[c.id]) x;
 IF cat IS NULL OR cat IN ('excluido','revision','pendiente_revision') THEN RETURN 'clasificacion'; END IF;
 IF cardinality(public._v5_segmentos(camp.contenido))>0 AND NOT cat=ANY(public._v5_segmentos(camp.contenido)) THEN RETURN 'segmento'; END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public._v5_ventana_base(p_campana uuid,p_revision integer,p_actor uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.campanas; d public.campana_destinatarios; q public.campana_qa_autorizaciones; ap public.campana_aprobaciones; motivo text;
BEGIN
 IF p_actor IS NULL OR public.has_role(p_actor,'admin') IS DISTINCT FROM true OR public.is_active_staff(p_actor) IS DISTINCT FROM true THEN RETURN 'NO_ADMIN'; END IF;
 IF p_campana IS DISTINCT FROM '3f2629f3-02ff-409a-9580-865785a4929c'::uuid OR p_revision IS DISTINCT FROM 1 THEN RETURN 'VENTANA_FUERA_ALCANCE'; END IF;
 IF public._v5_envio_habilitado() THEN RETURN 'GENERAL_DEBE_ESTAR_APAGADO'; END IF;
 SELECT * INTO c FROM public.campanas WHERE id=p_campana;
 IF NOT FOUND OR c.revision<>p_revision OR c.estado<>'aprobada' OR c.promocion_id IS NOT NULL THEN RETURN 'CAMPANA_NO_APROBADA'; END IF;
 SELECT * INTO ap FROM public.campana_aprobaciones WHERE id=public._v5_aprobacion_vigente(c.id);
 IF NOT FOUND OR ap.destinatarios<>1 OR ap.plantilla_id<>145739 OR ap.campana_revision<>1 THEN RETURN 'APROBACION_INVALIDA'; END IF;
 IF (SELECT count(*) FROM public.campana_destinatarios WHERE campana_id=c.id)<>1 THEN RETURN 'AUDIENCIA_NO_EXCLUSIVA'; END IF;
 SELECT * INTO d FROM public.campana_destinatarios WHERE campana_id=c.id;
 IF d.campana_revision<>1 OR d.aprobacion_id IS DISTINCT FROM ap.id OR d.kommo_contact_id IS DISTINCT FROM 76347399::bigint OR d.telefono IS DISTINCT FROM '+51964611716' THEN RETURN 'IDENTIDAD_DISTINTA'; END IF;
 IF EXISTS(SELECT 1 FROM public.campana_qa_procesamientos p WHERE p.destinatario_id=d.id AND p.revisado_at IS NULL AND p.estado NOT IN ('preparando','consumiendo')) THEN RETURN 'REVISION_ADMINISTRATIVA_REQUERIDA'; END IF;
 IF d.estado<>'pendiente' OR d.intentos<>0 OR d.claim_token IS NOT NULL OR d.solicitado_at IS NOT NULL THEN RETURN 'YA_PROCESADO'; END IF;
 IF d.consentimiento_id IS NOT NULL OR d.qa_autorizacion_id IS NULL THEN RETURN 'QA_EXCLUSIVA_REQUERIDA'; END IF;
 SELECT * INTO q FROM public.campana_qa_autorizaciones WHERE id=d.qa_autorizacion_id;
 IF NOT FOUND OR q.estado<>'vigente' OR q.revocado_at IS NOT NULL OR q.consumido_at IS NOT NULL OR q.expira_at<=clock_timestamp() OR q.otorgado_at>clock_timestamp() THEN RETURN 'QA_NO_VIGENTE'; END IF;
 motivo:=public._v5_motivo_qa(q.id,c.id,c.revision,d.cliente_id,d.kommo_contact_id,d.telefono);
 IF motivo IS NOT NULL THEN RETURN upper(motivo); END IF;
 IF EXISTS(SELECT 1 FROM public.consentimientos_promocionales WHERE cliente_id=d.cliente_id) THEN RETURN 'CONSENTIMIENTO_NO_ES_QA'; END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.consumir_ventana_qa_v5(p_ventana uuid,p_campana uuid,p_revision integer,p_contacto bigint,p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w public.campana_qa_ventanas; d public.campana_destinatarios; q public.campana_qa_autorizaciones; motivo text; t uuid; instante timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 SELECT * INTO w FROM public.campana_qa_ventanas WHERE id=p_ventana FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'codigo','VENTANA_INEXISTENTE'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.campana_qa_procesamientos p WHERE p.ventana_id=w.id AND p.actor=p_actor AND p.estado='consumiendo' AND p.revisado_at IS NULL) THEN RETURN jsonb_build_object('ok',false,'codigo','PROCESAMIENTO_REQUERIDO'); END IF;
 IF w.estado<>'abierta' OR w.expira_at<=clock_timestamp() THEN RETURN jsonb_build_object('ok',false,'codigo','VENTANA_CERRADA'); END IF;
 IF w.responsable IS DISTINCT FROM p_actor OR w.campana_id IS DISTINCT FROM p_campana OR w.campana_revision IS DISTINCT FROM p_revision OR w.kommo_contact_id IS DISTINCT FROM p_contacto THEN RETURN jsonb_build_object('ok',false,'codigo','VENTANA_FUERA_ALCANCE'); END IF;
 -- Consistent lock order with administrative QA revoke and campaign updates.
 PERFORM 1 FROM public.campanas WHERE id=w.campana_id FOR UPDATE;
 SELECT * INTO d FROM public.campana_destinatarios WHERE id=w.destinatario_id FOR UPDATE;
 SELECT * INTO q FROM public.campana_qa_autorizaciones WHERE id=w.qa_autorizacion_id FOR UPDATE;
 PERFORM 1 FROM public.clientes WHERE id=d.cliente_id FOR SHARE;
 motivo:=public._v5_ventana_base(p_campana,p_revision,p_actor);
 IF motivo IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'codigo',motivo); END IF;
 instante:=clock_timestamp();
 IF q.id IS DISTINCT FROM d.qa_autorizacion_id OR w.expira_at>q.expira_at OR w.expira_at<=instante OR q.expira_at<=instante THEN RETURN jsonb_build_object('ok',false,'codigo','VENTANA_VENCIDA'); END IF;
 t:=gen_random_uuid();
 UPDATE public.campana_qa_ventanas SET estado='consumida',consumida_at=instante,claim_token=t WHERE id=w.id;
 UPDATE public.campana_qa_autorizaciones SET estado='consumida',consumido_at=instante,destinatario_id=d.id WHERE id=q.id;
 UPDATE public.campana_destinatarios SET estado='procesando',intentos=1,claim_token=t,reclamado_at=instante,solicitado_at=instante,updated_at=instante WHERE id=d.id;
 PERFORM public._v5_limpiar_alcance_qa(q.campana_id,q.kommo_contact_id);
 RETURN jsonb_build_object('ok',true,'id',d.id,'claim_token',t,'kommo_contact_id',w.kommo_contact_id,'expira_at',w.expira_at,'server_now',instante,'telefono',w.telefono);
END $$;

CREATE OR REPLACE FUNCTION public.consultar_ventana_qa_v5(p_campana uuid,p_revision integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w public.campana_qa_ventanas; motivo text; estado_actual text; proceso public.campana_qa_procesamientos;
BEGIN
 PERFORM public._v5_exigir_admin();
 SELECT * INTO w FROM public.campana_qa_ventanas WHERE campana_id=p_campana ORDER BY abierta_at DESC,id DESC LIMIT 1;
 motivo:=public._v5_ventana_base(p_campana,p_revision,auth.uid());
 IF w.id IS NULL THEN RETURN jsonb_build_object('estado_actual','inexistente','habilitada',false,'motivo',coalesce(motivo,'VENTANA_INEXISTENTE'),'puede_abrir',motivo IS NULL); END IF;
 SELECT * INTO proceso FROM public.campana_qa_procesamientos WHERE destinatario_id=w.destinatario_id AND revisado_at IS NULL ORDER BY creado_at DESC,id DESC LIMIT 1;
 IF proceso.id IS NOT NULL THEN motivo:='REVISION_ADMINISTRATIVA_REQUERIDA'; END IF;
 estado_actual:=CASE WHEN w.estado='abierta' AND w.expira_at<=clock_timestamp() THEN 'vencida' ELSE w.estado END;
 IF w.responsable IS DISTINCT FROM auth.uid() THEN motivo:='VENTANA_OTRO_RESPONSABLE'; END IF;
 RETURN to_jsonb(w)||jsonb_build_object('proceso_id',proceso.id,'proceso_estado',proceso.estado,'proceso_codigo',proceso.codigo,'bloqueo_procesamiento',proceso.id IS NOT NULL,'puede_revisar',proceso.estado='fallo_antes_consumo' AND w.estado='revocada','estado_actual',estado_actual,'habilitada',estado_actual='abierta' AND motivo IS NULL,'motivo',coalesce(motivo,CASE WHEN estado_actual<>'abierta' THEN 'VENTANA_'||upper(estado_actual) END),'puede_abrir',proceso.id IS NULL AND estado_actual IN ('vencida','revocada') AND public._v5_ventana_base(p_campana,p_revision,auth.uid()) IS NULL);
END $$;

-- Service-only entry gate: persists BEFORE any remote verification or consumption.
CREATE FUNCTION public.iniciar_procesamiento_qa_v5(p_ventana uuid,p_actor uuid,p_request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w public.campana_qa_ventanas;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 SELECT * INTO w FROM public.campana_qa_ventanas WHERE id=p_ventana FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'codigo','VENTANA_INEXISTENTE'); END IF;
 IF p_actor IS NULL OR public.has_role(p_actor,'admin') IS DISTINCT FROM true OR public.is_active_staff(p_actor) IS DISTINCT FROM true THEN RETURN jsonb_build_object('ok',false,'codigo','NO_ADMIN'); END IF;
 IF w.responsable IS DISTINCT FROM p_actor THEN RETURN jsonb_build_object('ok',false,'codigo','VENTANA_OTRO_RESPONSABLE'); END IF;
 IF EXISTS(SELECT 1 FROM public.campana_qa_procesamientos WHERE ventana_id=w.id OR (destinatario_id=w.destinatario_id AND revisado_at IS NULL)) THEN RETURN jsonb_build_object('ok',false,'codigo','REVISION_ADMINISTRATIVA_REQUERIDA'); END IF;
 IF w.estado<>'abierta' OR w.expira_at<=clock_timestamp() THEN RETURN jsonb_build_object('ok',false,'codigo','VENTANA_CERRADA'); END IF;
 INSERT INTO public.campana_qa_procesamientos(id,ventana_id,destinatario_id,actor,estado,codigo,historial)
 VALUES(p_request,w.id,w.destinatario_id,p_actor,'preparando','PROCESAMIENTO_INICIADO',jsonb_build_array(jsonb_build_object('fase','preparando','at',clock_timestamp())));
 RETURN jsonb_build_object('ok',true,'proceso_id',p_request);
END $$;

-- Atomic subtransaction catches SQL errors BEFORE consumption and persists the failure outside it.
CREATE FUNCTION public.consumir_procesamiento_qa_v5(p_proceso uuid,p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.campana_qa_procesamientos; w public.campana_qa_ventanas; r jsonb; codigo text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 SELECT * INTO p FROM public.campana_qa_procesamientos WHERE id=p_proceso FOR UPDATE;
 IF NOT FOUND OR p.actor IS DISTINCT FROM p_actor OR p.estado<>'preparando' OR p.revisado_at IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'codigo','REVISION_ADMINISTRATIVA_REQUERIDA'); END IF;
 SELECT * INTO w FROM public.campana_qa_ventanas WHERE id=p.ventana_id FOR UPDATE;
 UPDATE public.campana_qa_procesamientos SET estado='consumiendo' WHERE id=p.id;
 BEGIN
  r:=public.consumir_ventana_qa_v5(w.id,w.campana_id,w.campana_revision,w.kommo_contact_id,p_actor);
 EXCEPTION WHEN OTHERS THEN
  codigo:='SQL_'||SQLSTATE;
  r:=jsonb_build_object('ok',false,'codigo',codigo);
 END;
 UPDATE public.campana_qa_procesamientos SET estado=CASE WHEN r->>'ok'='true' THEN 'consumido' ELSE 'fallo_antes_consumo' END,
 codigo=coalesce(r->>'codigo','CONSUMO_CONFIRMADO'),actualizado_at=clock_timestamp(),
 historial=historial||jsonb_build_array(jsonb_build_object('fase',CASE WHEN r->>'ok'='true' THEN 'consumido' ELSE 'fallo_antes_consumo' END,'codigo',r->>'codigo','at',clock_timestamp())) WHERE id=p.id;
 RETURN r||jsonb_build_object('fase',CASE WHEN r->>'ok'='true' THEN 'consumido' ELSE 'fallo_antes_consumo' END);
END $$;

CREATE FUNCTION public.finalizar_procesamiento_qa_v5(p_proceso uuid,p_actor uuid,p_estado text,p_codigo text,p_no_recibido boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.campana_qa_procesamientos; w public.campana_qa_ventanas; fase text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 SELECT * INTO p FROM public.campana_qa_procesamientos WHERE id=p_proceso FOR UPDATE;
 IF NOT FOUND OR p.actor IS DISTINCT FROM p_actor OR p.revisado_at IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'codigo','REVISION_ADMINISTRATIVA_REQUERIDA'); END IF;
 SELECT * INTO w FROM public.campana_qa_ventanas WHERE id=p.ventana_id FOR UPDATE;
 -- Terminal evidence is never overwritten by a late or second worker.
 IF p.estado NOT IN ('preparando','consumiendo','consumido') THEN RETURN jsonb_build_object('ok',true,'fase',p.estado); END IF;
 IF p_codigo IS NULL OR p_codigo !~ '^[A-Z0-9_]{1,100}$' THEN RAISE EXCEPTION 'CODIGO_INVALIDO'; END IF;
 fase:=CASE WHEN w.consumida_at IS NULL THEN 'fallo_antes_consumo' WHEN p_estado='solicitud_aceptada' THEN 'aceptado' WHEN p_no_recibido IS TRUE OR p_estado='error_definitivo' THEN 'fallo_despues_consumo' ELSE 'incierto' END;
 UPDATE public.campana_qa_procesamientos SET estado=fase,codigo=p_codigo,actualizado_at=clock_timestamp(),historial=historial||jsonb_build_array(jsonb_build_object('fase',fase,'codigo',p_codigo,'at',clock_timestamp())) WHERE id=p.id;
 RETURN jsonb_build_object('ok',true,'fase',fase);
END $$;

-- Review is explicit, audited and only possible for a terminal confirmed pre-consumption failure.
-- It never enables the same window, changes recipient/QA, or authorizes a new window by itself.
CREATE FUNCTION public.revisar_fallo_qa_v5(p_proceso uuid,p_motivo text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.campana_qa_procesamientos; w public.campana_qa_ventanas; d public.campana_destinatarios; q public.campana_qa_autorizaciones;
BEGIN
 PERFORM public._v5_exigir_admin();
 IF p_motivo IS NULL OR length(btrim(p_motivo))<10 THEN RAISE EXCEPTION 'MOTIVO_REVISION_REQUERIDO'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 SELECT * INTO p FROM public.campana_qa_procesamientos WHERE id=p_proceso FOR UPDATE;
 IF NOT FOUND OR p.estado<>'fallo_antes_consumo' THEN RAISE EXCEPTION 'REVISION_NO_SEGURA'; END IF;
 SELECT * INTO w FROM public.campana_qa_ventanas WHERE id=p.ventana_id FOR UPDATE;
 SELECT * INTO d FROM public.campana_destinatarios WHERE id=w.destinatario_id FOR UPDATE;
 SELECT * INTO q FROM public.campana_qa_autorizaciones WHERE id=w.qa_autorizacion_id FOR UPDATE;
 IF w.estado<>'revocada' OR w.consumida_at IS NOT NULL OR w.claim_token IS NOT NULL OR d.estado<>'pendiente' OR d.intentos<>0 OR d.claim_token IS NOT NULL OR d.solicitado_at IS NOT NULL OR q.consumido_at IS NOT NULL THEN RAISE EXCEPTION 'REVISION_NO_SEGURA'; END IF;
 IF p.revisado_at IS NULL THEN
 UPDATE public.campana_qa_procesamientos SET revisado_at=clock_timestamp(),revisado_por=auth.uid(),revision_motivo=upper(btrim(p_motivo)),historial=historial||jsonb_build_array(jsonb_build_object('fase','revision_administrativa','actor',auth.uid(),'motivo',upper(btrim(p_motivo)),'at',clock_timestamp())) WHERE id=p.id;
 END IF;
 RETURN jsonb_build_object('ok',true,'codigo','REVISION_REGISTRADA_SIN_APERTURA');
END $$;
REVOKE ALL ON FUNCTION public.iniciar_procesamiento_qa_v5(uuid,uuid,uuid),public.consumir_procesamiento_qa_v5(uuid,uuid),public.finalizar_procesamiento_qa_v5(uuid,uuid,text,text,boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.iniciar_procesamiento_qa_v5(uuid,uuid,uuid),public.consumir_procesamiento_qa_v5(uuid,uuid),public.finalizar_procesamiento_qa_v5(uuid,uuid,text,text,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.revisar_fallo_qa_v5(uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.revisar_fallo_qa_v5(uuid,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.abrir_ventana_qa_v5(p_campana uuid,p_revision integer,p_minutos integer DEFAULT 30,p_confirmo_configuracion boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE motivo text; d public.campana_destinatarios; q public.campana_qa_autorizaciones; w public.campana_qa_ventanas; inicio timestamptz;
BEGIN
 PERFORM public._v5_exigir_admin();
 IF p_confirmo_configuracion IS DISTINCT FROM true THEN RAISE EXCEPTION 'CONFIRMACION_CONFIGURACION_REQUERIDA'; END IF;
 IF p_minutos IS NULL OR p_minutos<1 OR p_minutos>30 THEN RAISE EXCEPTION 'VENTANA_MAXIMO_30_MINUTOS'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 IF EXISTS(SELECT 1 FROM public.campana_qa_procesamientos p JOIN public.campana_destinatarios dest ON dest.id=p.destinatario_id WHERE dest.campana_id=p_campana AND p.revisado_at IS NULL) THEN RAISE EXCEPTION 'REVISION_ADMINISTRATIVA_REQUERIDA'; END IF;
 motivo:=public._v5_ventana_base(p_campana,p_revision,auth.uid());
 IF motivo IS NOT NULL THEN RAISE EXCEPTION '%',motivo; END IF;
 IF EXISTS(SELECT 1 FROM public.campana_qa_ventanas WHERE estado='abierta' AND expira_at>clock_timestamp()) THEN RAISE EXCEPTION 'VENTANA_YA_ABIERTA'; END IF;
 SELECT * INTO d FROM public.campana_destinatarios WHERE campana_id=p_campana;
 SELECT * INTO q FROM public.campana_qa_autorizaciones WHERE id=d.qa_autorizacion_id;
 inicio:=clock_timestamp();
 INSERT INTO public.campana_qa_ventanas(campana_id,campana_revision,destinatario_id,qa_autorizacion_id,responsable,kommo_contact_id,telefono,abierta_at,expira_at)
 VALUES(p_campana,p_revision,d.id,q.id,auth.uid(),76347399,'+51964611716',inicio,least(inicio+make_interval(mins=>p_minutos),q.expira_at)) RETURNING * INTO w;
 RETURN to_jsonb(w);
END $$;

-- QA can never be dispatched through the legacy general worker, even if its switch changes later.
CREATE OR REPLACE FUNCTION public.reclamar_destinatarios_v5(p_campana uuid,p_limite integer)
 RETURNS SETOF public.campana_destinatarios LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE camp public.campanas; ap uuid; d public.campana_destinatarios; motivo text; n integer:=0;
BEGIN
 IF NOT public._v5_envio_habilitado() THEN RETURN; END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=p_campana FOR SHARE;
 IF NOT FOUND OR camp.estado<>'en_ejecucion' THEN RETURN; END IF;
 ap := public._v5_aprobacion_vigente(p_campana);
 IF ap IS NULL THEN RETURN; END IF;
 FOR d IN SELECT * FROM public.campana_destinatarios WHERE campana_id=p_campana AND aprobacion_id=ap AND estado='pendiente' AND qa_autorizacion_id IS NULL
  ORDER BY created_at,id FOR UPDATE SKIP LOCKED LOOP
  EXIT WHEN n>=least(greatest(p_limite,1),50);
  IF d.qa_autorizacion_id IS NOT NULL THEN
   motivo:=public._v5_motivo_qa(d.qa_autorizacion_id,d.campana_id,d.campana_revision,d.cliente_id,d.kommo_contact_id,d.telefono);
  ELSE
   motivo := public._v5_motivo_destinatario(d.cliente_id,d.kommo_contact_id,d.telefono,d.consentimiento_id,public._v5_segmentos(camp.contenido));
  END IF;
  IF motivo IS NULL AND EXISTS(SELECT 1 FROM public.campana_destinatarios o WHERE o.campana_id=p_campana AND o.id<>d.id
   AND o.estado IN ('procesando','solicitud_aceptada','entrega_acreditada','incierto')
   AND (o.cliente_id=d.cliente_id OR public._v5_mismo_telefono(o.telefono,d.telefono) OR o.kommo_contact_id=d.kommo_contact_id)) THEN motivo:='duplicado_envio'; END IF;
  IF motivo IS NOT NULL THEN
   UPDATE public.campana_destinatarios SET estado='excluido',motivo=motivo,updated_at=now() WHERE id=d.id;
  ELSE
   UPDATE public.campana_destinatarios SET estado='procesando',claim_token=gen_random_uuid(),reclamado_at=now(),intentos=intentos+1,updated_at=now()
    WHERE id=d.id RETURNING * INTO d;
   n := n+1; RETURN NEXT d;
  END IF;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.confirmar_antes_de_envio_v5(p_dest uuid,p_token uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE d public.campana_destinatarios; camp public.campanas; q public.campana_qa_autorizaciones; motivo text; n integer;
BEGIN
 SELECT * INTO d FROM public.campana_destinatarios WHERE id=p_dest FOR UPDATE;
 IF d.qa_autorizacion_id IS NOT NULL THEN RETURN false; END IF;
 IF NOT FOUND OR d.estado<>'procesando' OR d.claim_token IS DISTINCT FROM p_token OR d.solicitado_at IS NOT NULL THEN RETURN false; END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=d.campana_id;
 IF NOT public._v5_envio_habilitado() OR camp.estado<>'en_ejecucion' OR public._v5_aprobacion_vigente(camp.id) IS DISTINCT FROM d.aprobacion_id THEN
  UPDATE public.campana_destinatarios SET estado=CASE WHEN camp.estado IN ('cancelada','finalizada') THEN 'cancelado' ELSE 'pendiente' END,
   claim_token=NULL,updated_at=now() WHERE id=d.id;
  RETURN false;
 END IF;
 IF d.qa_autorizacion_id IS NOT NULL THEN
  SELECT * INTO q FROM public.campana_qa_autorizaciones WHERE id=d.qa_autorizacion_id FOR UPDATE;
  motivo:=public._v5_motivo_qa(q.id,d.campana_id,d.campana_revision,d.cliente_id,d.kommo_contact_id,d.telefono);
 ELSE
  motivo := public._v5_motivo_destinatario(d.cliente_id,d.kommo_contact_id,d.telefono,d.consentimiento_id,public._v5_segmentos(camp.contenido));
 END IF;
 IF motivo IS NOT NULL THEN
  UPDATE public.campana_destinatarios SET estado='excluido',motivo=motivo,claim_token=NULL,updated_at=now() WHERE id=d.id; RETURN false;
 END IF;
 IF q.id IS NOT NULL THEN
  UPDATE public.campana_qa_autorizaciones SET estado='consumida',consumido_at=now(),destinatario_id=d.id WHERE id=q.id AND estado='vigente' AND expira_at>now();
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN UPDATE public.campana_destinatarios SET estado='excluido',motivo='qa_consumida',claim_token=NULL,updated_at=now() WHERE id=d.id; RETURN false; END IF;
  PERFORM public._v5_limpiar_alcance_qa(q.campana_id,q.kommo_contact_id);
 END IF;
 UPDATE public.campana_destinatarios SET solicitado_at=now(),updated_at=now() WHERE id=d.id;
 RETURN true;
END $$;
