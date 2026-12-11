-- PREPARADO, NO APLICADO. Solo mediante lov_database--migration tras autorización productiva.
-- Flujo administrativo, audiencia individual y cola privada de campañas. NINGÚN envío:
-- la transición a en_ejecucion exige app_internal_config 'campanas_envio_habilitado'='true',
-- clave que no existe en producción; no hay cron ni función desplegada que reclame destinatarios.
ALTER TABLE public.campanas DROP CONSTRAINT campanas_estado_check;
ALTER TABLE public.campanas ADD CONSTRAINT campanas_estado_check CHECK (estado IN
 ('borrador','en_revision','aprobada','programada','en_ejecucion','pausada','cancelada','finalizada','archivada'));
ALTER TABLE public.campanas ADD COLUMN programada_para timestamptz;

CREATE TABLE public.campana_aprobaciones (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campana_id uuid NOT NULL REFERENCES public.campanas(id),
 campana_revision integer NOT NULL, contenido_huella text NOT NULL, audiencia_huella text NOT NULL,
 destinatarios integer NOT NULL, plantilla_id bigint NOT NULL, plantilla_huella text NOT NULL,
 promocion_id uuid, promocion_version integer, aprobado_por uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(campana_id, campana_revision)
);
CREATE INDEX campana_aprobaciones_user_idx ON public.campana_aprobaciones(aprobado_por);

CREATE TABLE public.campana_destinatarios (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campana_id uuid NOT NULL REFERENCES public.campanas(id),
 campana_revision integer NOT NULL, aprobacion_id uuid REFERENCES public.campana_aprobaciones(id),
 cliente_id uuid NOT NULL REFERENCES public.clientes(id), kommo_contact_id bigint, telefono text,
 consentimiento_id uuid REFERENCES public.consentimientos_promocionales(id),
 idempotencia text NOT NULL UNIQUE,
 estado text NOT NULL CHECK (estado IN ('pendiente','procesando','solicitud_aceptada','entrega_acreditada','error_definitivo','incierto','excluido','cancelado')),
 motivo text, intentos integer NOT NULL DEFAULT 0, claim_token uuid, reclamado_at timestamptz, solicitado_at timestamptz,
 resultado jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(campana_id, campana_revision, cliente_id)
);
-- One executable row per contact and phone in a campaign revision; exclusions keep their reason.
CREATE UNIQUE INDEX campana_dest_contacto_uq ON public.campana_destinatarios(campana_id,campana_revision,kommo_contact_id) WHERE estado<>'excluido';
CREATE UNIQUE INDEX campana_dest_telefono_uq ON public.campana_destinatarios(campana_id,campana_revision,telefono) WHERE estado<>'excluido';
CREATE INDEX campana_dest_cola_idx ON public.campana_destinatarios(campana_id, estado, created_at);
CREATE INDEX campana_dest_cliente_idx ON public.campana_destinatarios(cliente_id);
CREATE INDEX campana_dest_aprob_idx ON public.campana_destinatarios(aprobacion_id);
CREATE INDEX campana_dest_consent_idx ON public.campana_destinatarios(consentimiento_id);

GRANT SELECT ON public.campana_aprobaciones TO authenticated;
GRANT ALL ON public.campana_aprobaciones, public.campana_destinatarios TO service_role;
REVOKE ALL ON public.campana_destinatarios FROM anon, authenticated;
ALTER TABLE public.campana_aprobaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campana_destinatarios ENABLE ROW LEVEL SECURITY; -- private queue: no policies
CREATE POLICY campana_aprobaciones_admin_read ON public.campana_aprobaciones FOR SELECT TO authenticated
 USING ((select public.has_role((select auth.uid()), 'admin')) AND (select public.is_active_staff((select auth.uid()))));
CREATE TRIGGER v5_aprobaciones_inmutables BEFORE UPDATE OR DELETE ON public.campana_aprobaciones FOR EACH ROW EXECUTE FUNCTION public.fn_v5_historial_inmutable();

CREATE FUNCTION public._v5_envio_habilitado() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce((SELECT value='true' FROM public.app_internal_config WHERE key='campanas_envio_habilitado'),false) $$;
REVOKE ALL ON FUNCTION public._v5_envio_habilitado() FROM public, anon, authenticated;

CREATE FUNCTION public._v5_huella_contenido(p jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT md5((p - 'estado' - 'id')::text) $$;
CREATE FUNCTION public._v5_huella_audiencia(p_campana uuid,p_revision integer) RETURNS text LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT md5(coalesce(string_agg(cliente_id::text||'|'||coalesce(kommo_contact_id::text,'')||'|'||coalesce(telefono,'')||'|'||coalesce(consentimiento_id::text,''),',' ORDER BY cliente_id),''))
 FROM public.campana_destinatarios WHERE campana_id=p_campana AND campana_revision=p_revision $$;
REVOKE ALL ON FUNCTION public._v5_huella_audiencia(uuid,integer) FROM public, anon, authenticated;

-- Individual recipient checks shared by preparation and every pre-send revalidation.
CREATE FUNCTION public._v5_motivo_destinatario(p_cliente uuid,p_contacto bigint,p_telefono text,p_consentimiento uuid,p_segmentos text[])
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.clientes; k public.consentimientos_promocionales; cat text;
BEGIN
 SELECT * INTO c FROM public.clientes WHERE id=p_cliente;
 IF NOT FOUND OR NOT c.activo THEN RETURN 'archivado'; END IF;
 IF c.kommo_contact_id IS NULL THEN RETURN 'identidad'; END IF;
 IF p_contacto IS NOT NULL AND c.kommo_contact_id IS DISTINCT FROM p_contacto THEN RETURN 'contacto_cambio'; END IF;
 IF c.telefono IS NULL OR c.telefono !~ '^\+[1-9][0-9]{7,14}$' THEN RETURN 'telefono'; END IF;
 IF p_telefono IS NOT NULL AND c.telefono IS DISTINCT FROM p_telefono THEN RETURN 'telefono_cambio'; END IF;
 IF EXISTS(SELECT 1 FROM public.clientes o WHERE o.id<>c.id AND o.activo AND o.telefono=c.telefono) THEN RETURN 'duplicado_telefono'; END IF;
 IF EXISTS(SELECT 1 FROM public.clientes o WHERE o.id<>c.id AND o.activo AND o.kommo_contact_id=c.kommo_contact_id) THEN RETURN 'duplicado_contacto'; END IF;
 SELECT * INTO k FROM public.consentimientos_promocionales WHERE cliente_id=c.id ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN 'consentimiento'; END IF;
 IF k.estado='revocado' THEN RETURN 'revocado'; END IF;
 IF k.telefono IS DISTINCT FROM c.telefono THEN RETURN 'consentimiento'; END IF;
 IF p_consentimiento IS NOT NULL AND k.id IS DISTINCT FROM p_consentimiento THEN RETURN 'consentimiento_cambio'; END IF;
 SELECT x.categoria INTO cat FROM public.clasificacion_comercial_clientes(current_date, ARRAY[c.id]) x;
 IF cat IS NULL OR cat IN ('excluido','revision') THEN RETURN 'clasificacion'; END IF;
 IF cardinality(p_segmentos)>0 AND NOT cat = ANY(p_segmentos) THEN RETURN 'segmento'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._v5_motivo_destinatario(uuid,bigint,text,uuid,text[]) FROM public, anon, authenticated;

CREATE FUNCTION public._v5_segmentos(p jsonb) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(array_agg(x),'{}') FROM jsonb_array_elements_text(coalesce(p->'segmentos','[]')) x $$;

-- Content edits are only allowed before execution and always return to borrador (old approval is void).
CREATE OR REPLACE FUNCTION public.guardar_campana_v5(p_id uuid,p_contenido jsonb,p_revision integer,p_estado text DEFAULT 'borrador')
 RETURNS public.campanas LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actual public.campanas; resultado public.campanas; promo uuid; v_contenido jsonb;
BEGIN
 PERFORM public._v5_exigir_admin();
 IF p_id IS NULL OR p_estado IS NULL OR p_estado NOT IN ('borrador','cancelada','archivada') THEN RAISE EXCEPTION 'Estado no permitido'; END IF;
 PERFORM public._v5_validar_contenido(p_contenido);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 5));
 SELECT * INTO actual FROM public.campanas WHERE id=p_id FOR UPDATE;
 IF FOUND THEN
  IF p_revision IS DISTINCT FROM actual.revision THEN RAISE EXCEPTION 'CAMPAÑA_CAMBIO: vuelva a consultar'; END IF;
  IF actual.estado IN ('archivada','finalizada') OR (actual.estado='cancelada' AND p_estado<>'archivada') THEN RAISE EXCEPTION 'Campaña cerrada'; END IF;
  IF actual.estado IN ('en_ejecucion','pausada') THEN RAISE EXCEPTION 'Campaña en ejecución: use pausa o cancelación'; END IF;
  IF p_estado<>'borrador' AND p_contenido IS DISTINCT FROM actual.contenido THEN RAISE EXCEPTION 'No edite al cerrar'; END IF;
  IF p_estado='cancelada' AND actual.estado<>'borrador' THEN RAISE EXCEPTION 'Use la transición de cancelación'; END IF;
  IF p_estado='archivada' AND actual.estado NOT IN ('borrador','cancelada') THEN RAISE EXCEPTION 'Solo se archivan borradores o canceladas'; END IF;
 ELSE
  IF p_revision IS NOT NULL OR p_estado<>'borrador' THEN RAISE EXCEPTION 'Campaña inexistente o revisión inválida'; END IF;
 END IF;
 promo := nullif(p_contenido->'promocion'->>'id','')::uuid;
 v_contenido := p_contenido || jsonb_build_object('id',p_id,'nombre',upper(btrim(p_contenido->>'nombre')),'objetivo',upper(btrim(p_contenido->>'objetivo')),
  'descripcion',upper(coalesce(p_contenido->>'descripcion','')),'mensaje',upper(coalesce(p_contenido->>'mensaje','')),'plantilla',upper(coalesce(p_contenido->>'plantilla','')));
 IF actual.id IS NULL THEN
  INSERT INTO public.campanas(id,contenido,promocion_id) VALUES(p_id,v_contenido,promo) RETURNING * INTO resultado;
 ELSE
  UPDATE public.campanas SET contenido=v_contenido, promocion_id=promo, estado=p_estado, programada_para=NULL, revision=actual.revision+1,updated_by=auth.uid(),updated_at=now() WHERE id=p_id RETURNING * INTO resultado;
 END IF;
 RETURN resultado;
END $$;

CREATE FUNCTION public.preparar_destinatarios_v5(p_id uuid,p_revision integer,p_clientes uuid[])
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE camp public.campanas; cid uuid; c public.clientes; k uuid; motivo text; n integer:=0;
BEGIN
 PERFORM public._v5_exigir_admin();
 SELECT * INTO camp FROM public.campanas WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR camp.revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'CAMPAÑA_CAMBIO: vuelva a consultar'; END IF;
 IF camp.estado<>'en_revision' THEN RAISE EXCEPTION 'La audiencia se prepara en revisión'; END IF;
 IF coalesce(cardinality(p_clientes),0) NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'Audiencia vacía o demasiado grande'; END IF;
 IF EXISTS(SELECT 1 FROM public.campana_destinatarios WHERE campana_id=p_id AND campana_revision=p_revision) THEN RAISE EXCEPTION 'Audiencia ya preparada para esta revisión'; END IF;
 FOR cid IN SELECT DISTINCT x FROM unnest(p_clientes) x ORDER BY 1 LOOP
  SELECT * INTO c FROM public.clientes WHERE id=cid;
  motivo := public._v5_motivo_destinatario(cid,NULL,NULL,NULL,public._v5_segmentos(camp.contenido));
  SELECT id INTO k FROM public.consentimientos_promocionales WHERE cliente_id=cid ORDER BY revision DESC LIMIT 1;
  IF motivo IS NULL AND EXISTS(SELECT 1 FROM public.campana_destinatarios d WHERE d.campana_id=p_id AND d.campana_revision=p_revision AND d.estado<>'excluido' AND (d.telefono=c.telefono OR d.kommo_contact_id=c.kommo_contact_id)) THEN motivo:='duplicado_telefono'; END IF;
  INSERT INTO public.campana_destinatarios(campana_id,campana_revision,cliente_id,kommo_contact_id,telefono,consentimiento_id,idempotencia,estado,motivo)
  VALUES(p_id,p_revision,cid,c.kommo_contact_id,c.telefono,CASE WHEN motivo IS NULL THEN k END,p_id||':'||p_revision||':'||cid,
   CASE WHEN motivo IS NULL THEN 'pendiente' ELSE 'excluido' END,motivo);
  n := n + CASE WHEN motivo IS NULL THEN 1 ELSE 0 END;
 END LOOP;
 RETURN n;
END $$;

CREATE FUNCTION public.aprobar_campana_v5(p_id uuid,p_revision integer,p_plantilla_id bigint,p_plantilla_huella text)
 RETURNS public.campana_aprobaciones LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE camp public.campanas; pr public.promociones; r public.campana_aprobaciones; n integer;
BEGIN
 PERFORM public._v5_exigir_admin();
 SELECT * INTO camp FROM public.campanas WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR camp.revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'CAMPAÑA_CAMBIO: vuelva a consultar'; END IF;
 IF camp.estado<>'en_revision' THEN RAISE EXCEPTION 'Solo se aprueba una campaña en revisión'; END IF;
 IF p_plantilla_id IS NULL OR coalesce(length(p_plantilla_huella),0)<8 THEN RAISE EXCEPTION 'Plantilla aprobada obligatoria'; END IF;
 SELECT count(*) INTO n FROM public.campana_destinatarios WHERE campana_id=p_id AND campana_revision=p_revision AND estado='pendiente';
 IF n=0 THEN RAISE EXCEPTION 'Sin destinatarios habilitados'; END IF;
 IF camp.promocion_id IS NOT NULL THEN
  SELECT * INTO pr FROM public.promociones WHERE id=camp.promocion_id;
  -- Never advertise a benefit that contracts cannot apply today.
  IF NOT FOUND OR NOT pr.activo OR (pr.vigencia_fin IS NOT NULL AND pr.vigencia_fin<current_date) THEN RAISE EXCEPTION 'Promoción no utilizable en contratos'; END IF;
  IF (camp.contenido->'promocion'->>'version')::integer IS DISTINCT FROM pr.version THEN RAISE EXCEPTION 'Versión de promoción cambió'; END IF;
 END IF;
 INSERT INTO public.campana_aprobaciones(campana_id,campana_revision,contenido_huella,audiencia_huella,destinatarios,plantilla_id,plantilla_huella,promocion_id,promocion_version)
 VALUES(p_id,p_revision,public._v5_huella_contenido(camp.contenido),public._v5_huella_audiencia(p_id,p_revision),n,p_plantilla_id,p_plantilla_huella,camp.promocion_id,pr.version) RETURNING * INTO r;
 UPDATE public.campana_destinatarios SET aprobacion_id=r.id,updated_at=now() WHERE campana_id=p_id AND campana_revision=p_revision;
 UPDATE public.campanas SET estado='aprobada',updated_by=auth.uid(),updated_at=now() WHERE id=p_id; -- same revision: approval stays bound to it
 RETURN r;
END $$;

-- Valid approval = exists for the current revision and content/audience fingerprints still match.
CREATE FUNCTION public._v5_aprobacion_vigente(p_id uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT a.id FROM public.campanas c JOIN public.campana_aprobaciones a ON a.campana_id=c.id AND a.campana_revision=c.revision
 WHERE c.id=p_id AND a.contenido_huella=public._v5_huella_contenido(c.contenido)
 AND a.audiencia_huella=public._v5_huella_audiencia(c.id,c.revision) $$;
REVOKE ALL ON FUNCTION public._v5_aprobacion_vigente(uuid) FROM public, anon, authenticated;

CREATE FUNCTION public.transicion_campana_v5(p_id uuid,p_revision integer,p_estado text,p_programada timestamptz DEFAULT NULL)
 RETURNS public.campanas LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE camp public.campanas; r public.campanas; ok boolean;
BEGIN
 PERFORM public._v5_exigir_admin();
 SELECT * INTO camp FROM public.campanas WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR camp.revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'CAMPAÑA_CAMBIO: vuelva a consultar'; END IF;
 ok := (camp.estado,p_estado) IN (('borrador','en_revision'),('en_revision','borrador'),('aprobada','programada'),('programada','aprobada'),
  ('programada','en_ejecucion'),('en_ejecucion','pausada'),('pausada','en_ejecucion'),('en_ejecucion','finalizada'),('pausada','finalizada'))
  OR (p_estado='cancelada' AND camp.estado IN ('en_revision','aprobada','programada','en_ejecucion','pausada'));
 IF NOT ok THEN RAISE EXCEPTION 'Transición no permitida: % → %',camp.estado,p_estado; END IF;
 IF p_estado IN ('programada','en_ejecucion') AND public._v5_aprobacion_vigente(p_id) IS NULL THEN RAISE EXCEPTION 'Aprobación inexistente o invalidada'; END IF;
 IF p_estado='programada' AND (p_programada IS NULL OR p_programada<=now()) THEN RAISE EXCEPTION 'Programación futura obligatoria'; END IF;
 IF p_estado='en_ejecucion' AND NOT public._v5_envio_habilitado() THEN RAISE EXCEPTION 'ENVIO_DESHABILITADO: la ejecución real no está autorizada'; END IF;
 IF p_estado='finalizada' AND EXISTS(SELECT 1 FROM public.campana_destinatarios WHERE campana_id=p_id AND estado='procesando') THEN RAISE EXCEPTION 'Hay destinatarios en proceso'; END IF;
 -- Cancel/finish stops only what Kommo has not accepted; accepted/uncertain stay as evidence.
 IF p_estado IN ('cancelada','finalizada') THEN
  UPDATE public.campana_destinatarios SET estado='cancelado',motivo=p_estado,updated_at=now() WHERE campana_id=p_id AND estado='pendiente';
 END IF;
 UPDATE public.campanas SET estado=p_estado,programada_para=CASE WHEN p_estado='programada' THEN p_programada WHEN p_estado IN ('aprobada','cancelada') THEN NULL ELSE programada_para END,
  updated_by=auth.uid(),updated_at=now() WHERE id=p_id RETURNING * INTO r;
 RETURN r;
END $$;

-- Service-only. Short transaction; the external call happens after COMMIT.
CREATE FUNCTION public.reclamar_destinatarios_v5(p_campana uuid,p_limite integer)
 RETURNS SETOF public.campana_destinatarios LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE camp public.campanas; ap uuid; d public.campana_destinatarios; motivo text; n integer:=0;
BEGIN
 IF NOT public._v5_envio_habilitado() THEN RETURN; END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=p_campana FOR SHARE;
 IF NOT FOUND OR camp.estado<>'en_ejecucion' THEN RETURN; END IF;
 ap := public._v5_aprobacion_vigente(p_campana);
 IF ap IS NULL THEN RETURN; END IF;
 FOR d IN SELECT * FROM public.campana_destinatarios WHERE campana_id=p_campana AND aprobacion_id=ap AND estado='pendiente'
  ORDER BY created_at,id FOR UPDATE SKIP LOCKED LOOP
  EXIT WHEN n>=least(greatest(p_limite,1),50);
  motivo := public._v5_motivo_destinatario(d.cliente_id,d.kommo_contact_id,d.telefono,d.consentimiento_id,public._v5_segmentos(camp.contenido));
  IF motivo IS NULL AND EXISTS(SELECT 1 FROM public.campana_destinatarios o WHERE o.campana_id=p_campana AND o.id<>d.id
   AND o.estado IN ('procesando','solicitud_aceptada','entrega_acreditada','incierto')
   AND (o.cliente_id=d.cliente_id OR o.telefono=d.telefono OR o.kommo_contact_id=d.kommo_contact_id)) THEN motivo:='duplicado_envio'; END IF;
  IF motivo IS NOT NULL THEN
   UPDATE public.campana_destinatarios SET estado='excluido',motivo=motivo,updated_at=now() WHERE id=d.id;
  ELSE
   UPDATE public.campana_destinatarios SET estado='procesando',claim_token=gen_random_uuid(),reclamado_at=now(),intentos=intentos+1,updated_at=now()
    WHERE id=d.id RETURNING * INTO d;
   n := n+1; RETURN NEXT d;
  END IF;
 END LOOP;
END $$;

-- Immediately before the external call: campaign must still be running and the recipient still valid.
CREATE FUNCTION public.confirmar_antes_de_envio_v5(p_dest uuid,p_token uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE d public.campana_destinatarios; camp public.campanas; motivo text;
BEGIN
 SELECT * INTO d FROM public.campana_destinatarios WHERE id=p_dest FOR UPDATE;
 IF NOT FOUND OR d.estado<>'procesando' OR d.claim_token IS DISTINCT FROM p_token THEN RETURN false; END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=d.campana_id;
 IF NOT public._v5_envio_habilitado() OR camp.estado<>'en_ejecucion' OR public._v5_aprobacion_vigente(camp.id) IS DISTINCT FROM d.aprobacion_id THEN
  UPDATE public.campana_destinatarios SET estado=CASE WHEN camp.estado IN ('cancelada','finalizada') THEN 'cancelado' ELSE 'pendiente' END,
   claim_token=NULL,updated_at=now() WHERE id=d.id;
  RETURN false;
 END IF;
 motivo := public._v5_motivo_destinatario(d.cliente_id,d.kommo_contact_id,d.telefono,d.consentimiento_id,public._v5_segmentos(camp.contenido));
 IF motivo IS NOT NULL THEN
  UPDATE public.campana_destinatarios SET estado='excluido',motivo=motivo,claim_token=NULL,updated_at=now() WHERE id=d.id; RETURN false;
 END IF;
 UPDATE public.campana_destinatarios SET solicitado_at=now(),updated_at=now() WHERE id=d.id; -- marks possible remote effect
 RETURN true;
END $$;

-- Token-fenced result. HTTP 202 => solicitud_aceptada, never delivery. Uncertain is terminal until manual reconciliation.
CREATE FUNCTION public.registrar_resultado_v5(p_dest uuid,p_token uuid,p_estado text,p_detalle jsonb)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.campana_destinatarios;
BEGIN
 IF p_estado NOT IN ('solicitud_aceptada','error_definitivo','incierto','pendiente') THEN RAISE EXCEPTION 'Resultado no permitido'; END IF;
 SELECT * INTO d FROM public.campana_destinatarios WHERE id=p_dest FOR UPDATE;
 IF NOT FOUND OR d.estado<>'procesando' OR d.claim_token IS DISTINCT FROM p_token THEN RETURN false; END IF;
 -- 'pendiente' only when Kommo provably did not receive the request (no solicitado_at).
 IF p_estado='pendiente' AND d.solicitado_at IS NOT NULL AND coalesce(p_detalle->>'no_recibido','')<>'true' THEN p_estado:='incierto'; END IF;
 UPDATE public.campana_destinatarios SET estado=p_estado,claim_token=NULL,resultado=resultado||jsonb_build_object('ultimo',coalesce(p_detalle,'{}'::jsonb),'at',now()),
  motivo=CASE WHEN p_estado IN ('error_definitivo','incierto') THEN coalesce(p_detalle->>'codigo',p_estado) ELSE motivo END,updated_at=now() WHERE id=d.id;
 RETURN true;
END $$;

CREATE FUNCTION public.indicadores_campana_v5(p_id uuid) RETURNS TABLE(estado text,total bigint) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM public._v5_exigir_admin();
 RETURN QUERY SELECT d.estado,count(*) FROM public.campana_destinatarios d JOIN public.campanas c ON c.id=d.campana_id AND c.revision=d.campana_revision WHERE d.campana_id=p_id GROUP BY d.estado; END $$;

REVOKE ALL ON FUNCTION public._v5_motivo_destinatario(uuid,bigint,text,uuid,text[]) FROM public,anon,authenticated;
REVOKE ALL ON FUNCTION public.preparar_destinatarios_v5(uuid,integer,uuid[]), public.aprobar_campana_v5(uuid,integer,bigint,text),
 public.transicion_campana_v5(uuid,integer,text,timestamptz), public.indicadores_campana_v5(uuid),
 public.reclamar_destinatarios_v5(uuid,integer), public.confirmar_antes_de_envio_v5(uuid,uuid), public.registrar_resultado_v5(uuid,uuid,text,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.preparar_destinatarios_v5(uuid,integer,uuid[]), public.aprobar_campana_v5(uuid,integer,bigint,text),
 public.transicion_campana_v5(uuid,integer,text,timestamptz), public.indicadores_campana_v5(uuid) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reclamar_destinatarios_v5(uuid,integer), public.confirmar_antes_de_envio_v5(uuid,uuid), public.registrar_resultado_v5(uuid,uuid,text,jsonb) TO service_role;
