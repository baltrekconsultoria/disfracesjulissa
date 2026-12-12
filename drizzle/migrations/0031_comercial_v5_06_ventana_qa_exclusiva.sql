-- Ventana QA exclusiva. No activa interruptores, no inserta ventanas y no cambia campañas.
CREATE TABLE public.campana_qa_ventanas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 campana_id uuid NOT NULL REFERENCES public.campanas(id),
 campana_revision integer NOT NULL CHECK(campana_revision=1),
 destinatario_id uuid NOT NULL REFERENCES public.campana_destinatarios(id),
 qa_autorizacion_id uuid NOT NULL REFERENCES public.campana_qa_autorizaciones(id),
 responsable uuid NOT NULL,
 kommo_contact_id bigint NOT NULL CHECK(kommo_contact_id=76347399),
 telefono text NOT NULL CHECK(telefono='+51964611716'),
 salesbot_id bigint NOT NULL DEFAULT 209475 CHECK(salesbot_id=209475),
 plantilla_id bigint NOT NULL DEFAULT 145739 CHECK(plantilla_id=145739),
 fuente_id bigint NOT NULL DEFAULT 31554 CHECK(fuente_id=31554),
 abierta_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expira_at timestamptz NOT NULL,
 estado text NOT NULL DEFAULT 'abierta' CHECK(estado IN ('abierta','consumida','revocada')),
 consumida_at timestamptz, revocada_at timestamptz, revocada_por uuid,
 claim_token uuid,
 CHECK(campana_id='3f2629f3-02ff-409a-9580-865785a4929c'),
 CHECK(expira_at>abierta_at AND expira_at<=abierta_at+interval '30 minutes')
);
GRANT ALL ON public.campana_qa_ventanas TO service_role;
REVOKE ALL ON public.campana_qa_ventanas FROM anon,authenticated;
ALTER TABLE public.campana_qa_ventanas ENABLE ROW LEVEL SECURITY;
CREATE INDEX campana_qa_ventanas_campana_idx ON public.campana_qa_ventanas(campana_id,abierta_at DESC);
CREATE INDEX campana_qa_ventanas_dest_idx ON public.campana_qa_ventanas(destinatario_id);
CREATE INDEX campana_qa_ventanas_qa_idx ON public.campana_qa_ventanas(qa_autorizacion_id);
CREATE INDEX campana_qa_ventanas_responsable_idx ON public.campana_qa_ventanas(responsable);

-- Private shared validation: SQL clock, approval fingerprints and existing canonical QA rules.
CREATE FUNCTION public._v5_ventana_base(p_campana uuid,p_revision integer,p_actor uuid) RETURNS text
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
 IF d.estado<>'pendiente' OR d.intentos<>0 OR d.claim_token IS NOT NULL OR d.solicitado_at IS NOT NULL THEN RETURN 'YA_PROCESADO'; END IF;
 IF d.consentimiento_id IS NOT NULL OR d.qa_autorizacion_id IS NULL THEN RETURN 'QA_EXCLUSIVA_REQUERIDA'; END IF;
 SELECT * INTO q FROM public.campana_qa_autorizaciones WHERE id=d.qa_autorizacion_id;
 IF NOT FOUND OR q.estado<>'vigente' OR q.revocado_at IS NOT NULL OR q.consumido_at IS NOT NULL OR q.expira_at<=clock_timestamp() OR q.otorgado_at>clock_timestamp() THEN RETURN 'QA_NO_VIGENTE'; END IF;
 motivo:=public._v5_motivo_qa(q.id,c.id,c.revision,d.cliente_id,d.kommo_contact_id,d.telefono);
 IF motivo IS NOT NULL THEN RETURN upper(motivo); END IF;
 IF EXISTS(SELECT 1 FROM public.consentimientos_promocionales WHERE cliente_id=d.cliente_id) THEN RETURN 'CONSENTIMIENTO_NO_ES_QA'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._v5_ventana_base(uuid,integer,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._v5_ventana_base(uuid,integer,uuid) TO service_role;

CREATE FUNCTION public.abrir_ventana_qa_v5(p_campana uuid,p_revision integer,p_minutos integer DEFAULT 30,p_confirmo_configuracion boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE motivo text; d public.campana_destinatarios; q public.campana_qa_autorizaciones; w public.campana_qa_ventanas; inicio timestamptz;
BEGIN
 PERFORM public._v5_exigir_admin();
 IF p_confirmo_configuracion IS DISTINCT FROM true THEN RAISE EXCEPTION 'CONFIRMACION_CONFIGURACION_REQUERIDA'; END IF;
 IF p_minutos IS NULL OR p_minutos<1 OR p_minutos>30 THEN RAISE EXCEPTION 'VENTANA_MAXIMO_30_MINUTOS'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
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

CREATE FUNCTION public.consultar_ventana_qa_v5(p_campana uuid,p_revision integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w public.campana_qa_ventanas; motivo text; estado_actual text;
BEGIN
 PERFORM public._v5_exigir_admin();
 SELECT * INTO w FROM public.campana_qa_ventanas WHERE campana_id=p_campana ORDER BY abierta_at DESC,id DESC LIMIT 1;
 motivo:=public._v5_ventana_base(p_campana,p_revision,auth.uid());
 IF w.id IS NULL THEN RETURN jsonb_build_object('estado_actual','inexistente','habilitada',false,'motivo',coalesce(motivo,'VENTANA_INEXISTENTE'),'puede_abrir',motivo IS NULL); END IF;
 estado_actual:=CASE WHEN w.estado='abierta' AND w.expira_at<=clock_timestamp() THEN 'vencida' ELSE w.estado END;
 IF w.responsable IS DISTINCT FROM auth.uid() THEN motivo:='VENTANA_OTRO_RESPONSABLE'; END IF;
 RETURN to_jsonb(w)||jsonb_build_object('estado_actual',estado_actual,'habilitada',estado_actual='abierta' AND motivo IS NULL,'motivo',coalesce(motivo,CASE WHEN estado_actual<>'abierta' THEN 'VENTANA_'||upper(estado_actual) END),'puede_abrir',estado_actual IN ('vencida','revocada') AND public._v5_ventana_base(p_campana,p_revision,auth.uid()) IS NULL);
END $$;

CREATE FUNCTION public.cerrar_ventana_qa_v5(p_ventana uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w public.campana_qa_ventanas;
BEGIN
 PERFORM public._v5_exigir_admin();
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 SELECT * INTO w FROM public.campana_qa_ventanas WHERE id=p_ventana FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'VENTANA_INEXISTENTE'; END IF;
 IF w.estado='abierta' THEN
  UPDATE public.campana_qa_ventanas SET estado='revocada',revocada_at=clock_timestamp(),revocada_por=auth.uid() WHERE id=w.id RETURNING * INTO w;
 END IF;
 -- Consumed means the irreversible external attempt is already authorized; it cannot be recalled.
 RETURN to_jsonb(w);
END $$;
REVOKE ALL ON FUNCTION public.abrir_ventana_qa_v5(uuid,integer,integer,boolean),public.consultar_ventana_qa_v5(uuid,integer),public.cerrar_ventana_qa_v5(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.abrir_ventana_qa_v5(uuid,integer,integer,boolean),public.consultar_ventana_qa_v5(uuid,integer),public.cerrar_ventana_qa_v5(uuid) TO authenticated,service_role;

-- Service-only final authorization. Actor is derived from the JWT by the handler, not request input.
CREATE FUNCTION public.consumir_ventana_qa_v5(p_ventana uuid,p_campana uuid,p_revision integer,p_contacto bigint,p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w public.campana_qa_ventanas; d public.campana_destinatarios; q public.campana_qa_autorizaciones; motivo text; t uuid; instante timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 SELECT * INTO w FROM public.campana_qa_ventanas WHERE id=p_ventana FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'codigo','VENTANA_INEXISTENTE'); END IF;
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
REVOKE ALL ON FUNCTION public.consumir_ventana_qa_v5(uuid,uuid,integer,bigint,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consumir_ventana_qa_v5(uuid,uuid,integer,bigint,uuid) TO service_role;
