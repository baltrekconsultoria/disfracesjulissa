-- Comercial V5 — Autorizaciones QA separadas del consentimiento comercial. PREPARADO, NO APLICADO.
-- Una autorización QA vale para UNA campaña+revisión, cliente, contacto y teléfono; máximo 48 h y UNA
-- confirmación previa a Kommo. Vencimiento, revocación o consumo (incluso incierto) la inutilizan.
-- No inserta ni modifica consentimientos comerciales, no envía, no crea cron ni toca Kommo.
CREATE TABLE public.campana_qa_autorizaciones (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cliente_id uuid NOT NULL REFERENCES public.clientes(id),
 campana_id uuid NOT NULL REFERENCES public.campanas(id),
 campana_revision integer NOT NULL CHECK (campana_revision>0),
 kommo_contact_id bigint NOT NULL CHECK (kommo_contact_id>0),
 telefono text NOT NULL CHECK (telefono ~ '^\+[1-9][0-9]{7,14}$'),
 evidencia text NOT NULL CHECK (length(btrim(evidencia))>=5),
 otorgado_por uuid NOT NULL,
 otorgado_at timestamptz NOT NULL,
 expira_at timestamptz NOT NULL,
 estado text NOT NULL DEFAULT 'vigente' CHECK (estado IN ('vigente','consumida','revocada')),
 consumido_at timestamptz, destinatario_id uuid REFERENCES public.campana_destinatarios(id), resultado text,
 revocado_at timestamptz, revocado_por uuid, motivo_revocacion text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(campana_id,campana_revision,kommo_contact_id),
 UNIQUE(campana_id,campana_revision,cliente_id),
 CHECK (expira_at>otorgado_at AND expira_at<=otorgado_at+interval '48 hours')
);
GRANT ALL ON public.campana_qa_autorizaciones TO service_role;
REVOKE ALL ON public.campana_qa_autorizaciones FROM public,anon,authenticated;
ALTER TABLE public.campana_qa_autorizaciones ENABLE ROW LEVEL SECURITY; -- historial privado: solo RPC administrativa
CREATE INDEX campana_qa_cliente_idx ON public.campana_qa_autorizaciones(cliente_id,created_at DESC);
CREATE INDEX campana_qa_telefono_idx ON public.campana_qa_autorizaciones(telefono,estado,expira_at);
CREATE INDEX campana_qa_destinatario_idx ON public.campana_qa_autorizaciones(destinatario_id);

ALTER TABLE public.campana_destinatarios ADD COLUMN qa_autorizacion_id uuid REFERENCES public.campana_qa_autorizaciones(id);
CREATE INDEX campana_dest_qa_idx ON public.campana_destinatarios(qa_autorizacion_id);
ALTER TABLE public.consentimiento_bajas_v5 ADD COLUMN evidencia text;
ALTER TABLE public.consentimiento_bajas_v5 ADD COLUMN registrado_por uuid;
ALTER TABLE public.consentimiento_bajas_v5 ADD COLUMN qa_revocadas integer NOT NULL DEFAULT 0;
ALTER TABLE public.consentimiento_bajas_v5 ADD COLUMN origen text NOT NULL DEFAULT 'KOMMO_BAJA';

CREATE FUNCTION public._v5_limpiar_alcance_qa(p_campana uuid,p_contacto bigint)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE raw text; v jsonb;
BEGIN
 SELECT value INTO raw FROM public.app_internal_config WHERE key='campanas_qa_alcance';
 IF NOT FOUND THEN RETURN; END IF;
 BEGIN
  v:=raw::jsonb;
  IF v->>'campana_id'=p_campana::text AND (v->>'kommo_contact_id')::bigint=p_contacto THEN
   DELETE FROM public.app_internal_config WHERE key='campanas_qa_alcance';
  END IF;
 EXCEPTION WHEN OTHERS THEN NULL; -- un alcance ilegible ya está cerrado; no impedir revocar/consumir
 END;
END $$;
REVOKE ALL ON FUNCTION public._v5_limpiar_alcance_qa(uuid,bigint) FROM public,anon,authenticated;

CREATE FUNCTION public._v5_alcance_qa_valido(p_qa uuid)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.campana_qa_autorizaciones; raw text; v jsonb; exp timestamptz;
BEGIN
 SELECT * INTO q FROM public.campana_qa_autorizaciones WHERE id=p_qa;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT value INTO raw FROM public.app_internal_config WHERE key='campanas_qa_alcance';
 IF NOT FOUND THEN RETURN false; END IF;
 BEGIN
  v:=raw::jsonb;
  IF jsonb_typeof(v)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(v))<>3
   OR NOT (v ?& ARRAY['campana_id','kommo_contact_id','expira_at']) THEN RETURN false; END IF;
  IF v->>'campana_id'<>q.campana_id::text OR (v->>'kommo_contact_id')::bigint<>q.kommo_contact_id THEN RETURN false; END IF;
  exp:=(v->>'expira_at')::timestamptz;
  RETURN exp>now() AND exp<=q.expira_at AND exp<=now()+interval '48 hours';
 EXCEPTION WHEN OTHERS THEN RETURN false;
 END;
END $$;
REVOKE ALL ON FUNCTION public._v5_alcance_qa_valido(uuid) FROM public,anon,authenticated;

CREATE FUNCTION public._v5_motivo_qa(p_qa uuid,p_campana uuid,p_revision integer,p_cliente uuid,p_contacto bigint,p_telefono text)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.campana_qa_autorizaciones; c public.clientes; camp public.campanas; cat text;
BEGIN
 SELECT * INTO q FROM public.campana_qa_autorizaciones WHERE id=p_qa;
 IF NOT FOUND THEN RETURN 'qa_autorizacion'; END IF;
 IF q.estado='consumida' THEN RETURN 'qa_consumida'; END IF;
 IF q.estado='revocada' THEN RETURN 'qa_revocada'; END IF;
 IF q.otorgado_at>now() OR q.expira_at<=now() OR q.expira_at>q.otorgado_at+interval '48 hours' THEN RETURN 'qa_vencida'; END IF;
 IF q.campana_id<>p_campana OR q.campana_revision<>p_revision OR q.cliente_id<>p_cliente
  OR q.kommo_contact_id IS DISTINCT FROM p_contacto OR q.telefono IS DISTINCT FROM p_telefono THEN RETURN 'qa_vinculo_cambio'; END IF;
 IF q.otorgado_por IS NULL OR length(btrim(q.evidencia))<5 THEN RETURN 'qa_evidencia'; END IF;
 IF EXISTS(SELECT 1 FROM public.consentimiento_bajas_v5 b WHERE b.telefono=q.telefono) THEN RETURN 'baja'; END IF;
 IF NOT public._v5_alcance_qa_valido(q.id) THEN RETURN 'qa_alcance'; END IF;
 SELECT * INTO c FROM public.clientes WHERE id=p_cliente;
 IF NOT FOUND OR NOT c.activo THEN RETURN 'archivado'; END IF;
 IF c.kommo_contact_id IS NULL OR c.kommo_contact_id IS DISTINCT FROM q.kommo_contact_id THEN RETURN 'contacto_cambio'; END IF;
 IF c.telefono IS NULL OR c.telefono IS DISTINCT FROM q.telefono THEN RETURN 'telefono_cambio'; END IF;
 IF EXISTS(SELECT 1 FROM public.clientes o WHERE o.id<>c.id AND o.activo AND o.telefono=c.telefono) THEN RETURN 'duplicado_telefono'; END IF;
 IF EXISTS(SELECT 1 FROM public.clientes o WHERE o.id<>c.id AND o.activo AND o.kommo_contact_id=c.kommo_contact_id) THEN RETURN 'duplicado_contacto'; END IF;
 SELECT * INTO camp FROM public.campanas WHERE id=p_campana;
 IF NOT FOUND OR camp.revision<>p_revision THEN RETURN 'qa_vinculo_cambio'; END IF;
 SELECT x.categoria INTO cat FROM public.clasificacion_comercial_clientes(current_date,ARRAY[c.id]) x;
 IF cat IS NULL OR cat IN ('excluido','revision') THEN RETURN 'clasificacion'; END IF;
 IF cardinality(public._v5_segmentos(camp.contenido))>0 AND NOT cat=ANY(public._v5_segmentos(camp.contenido)) THEN RETURN 'segmento'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._v5_motivo_qa(uuid,uuid,integer,uuid,bigint,text) FROM public,anon,authenticated;

CREATE FUNCTION public.registrar_autorizacion_qa_v5(p_cliente uuid,p_campana uuid,p_revision integer,p_contacto bigint,p_telefono text,p_evidencia text,p_otorgado timestamptz,p_expira timestamptz)
 RETURNS public.campana_qa_autorizaciones LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.clientes; camp public.campanas; q public.campana_qa_autorizaciones;
BEGIN
 PERFORM public._v5_exigir_admin();
 IF p_cliente IS NULL OR p_campana IS NULL OR p_revision IS NULL OR p_revision<1 OR p_contacto IS NULL OR p_contacto<1
  OR p_telefono IS NULL OR p_telefono!~'^\+[1-9][0-9]{7,14}$' OR coalesce(length(btrim(p_evidencia)),0)<5
  OR p_otorgado IS NULL OR p_expira IS NULL OR p_otorgado>now() OR p_expira<=now()
  OR p_expira<=p_otorgado OR p_expira>p_otorgado+interval '48 hours' THEN RAISE EXCEPTION 'QA_DATOS_INVALIDOS'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48)); -- serializa también BAJA y otras QA
 SELECT * INTO camp FROM public.campanas WHERE id=p_campana FOR UPDATE;
 IF NOT FOUND OR camp.revision<>p_revision OR camp.estado IN ('cancelada','finalizada','archivada') THEN RAISE EXCEPTION 'QA_CAMPANA_VERSION'; END IF;
 IF EXISTS(SELECT 1 FROM public.campana_destinatarios d WHERE d.campana_id=p_campana AND d.campana_revision=p_revision) THEN RAISE EXCEPTION 'QA_AUDIENCIA_YA_PREPARADA'; END IF;
 SELECT * INTO c FROM public.clientes WHERE id=p_cliente FOR UPDATE;
 IF NOT FOUND OR NOT c.activo OR c.kommo_contact_id IS DISTINCT FROM p_contacto OR c.telefono IS DISTINCT FROM p_telefono THEN RAISE EXCEPTION 'QA_IDENTIDAD'; END IF;
 IF EXISTS(SELECT 1 FROM public.clientes o WHERE o.id<>c.id AND o.activo AND (o.telefono=c.telefono OR o.kommo_contact_id=c.kommo_contact_id)) THEN RAISE EXCEPTION 'QA_NUMERO_COMPARTIDO'; END IF;
 IF EXISTS(SELECT 1 FROM public.consentimiento_bajas_v5 b WHERE b.telefono=p_telefono) THEN RAISE EXCEPTION 'QA_BAJA_VIGENTE'; END IF;
 IF EXISTS(SELECT 1 FROM public.campana_qa_autorizaciones x WHERE x.estado='vigente' AND x.expira_at>now()
  AND (x.campana_id<>p_campana OR x.kommo_contact_id<>p_contacto)) THEN RAISE EXCEPTION 'QA_OTRA_AUTORIZACION_VIGENTE'; END IF;
 BEGIN
  INSERT INTO public.campana_qa_autorizaciones(cliente_id,campana_id,campana_revision,kommo_contact_id,telefono,evidencia,otorgado_por,otorgado_at,expira_at)
  VALUES(p_cliente,p_campana,p_revision,p_contacto,p_telefono,btrim(p_evidencia),auth.uid(),p_otorgado,p_expira) RETURNING * INTO q;
 EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'QA_YA_REGISTRADA';
 END;
 INSERT INTO public.app_internal_config(key,value,updated_at)
 VALUES('campanas_qa_alcance',jsonb_build_object('campana_id',p_campana,'kommo_contact_id',p_contacto,'expira_at',p_expira)::text,now())
 ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now();
 RETURN q;
END $$;

CREATE FUNCTION public.listar_autorizaciones_qa_v5(p_cliente uuid)
 RETURNS TABLE(id uuid,cliente_id uuid,campana_id uuid,campana_revision integer,kommo_contact_id bigint,telefono text,evidencia text,
 otorgado_por uuid,otorgado_at timestamptz,expira_at timestamptz,estado text,estado_actual text,consumido_at timestamptz,
 destinatario_id uuid,resultado text,revocado_at timestamptz,revocado_por uuid,motivo_revocacion text,created_at timestamptz)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public._v5_exigir_admin();
 RETURN QUERY SELECT q.id,q.cliente_id,q.campana_id,q.campana_revision,q.kommo_contact_id,q.telefono,q.evidencia,q.otorgado_por,
 q.otorgado_at,q.expira_at,q.estado,CASE WHEN q.estado='vigente' AND q.expira_at<=now() THEN 'vencida' ELSE q.estado END,
 q.consumido_at,q.destinatario_id,q.resultado,q.revocado_at,q.revocado_por,q.motivo_revocacion,q.created_at
 FROM public.campana_qa_autorizaciones q WHERE q.cliente_id=p_cliente ORDER BY q.created_at DESC,q.id LIMIT 50;
END $$;

CREATE FUNCTION public.revocar_autorizacion_qa_v5(p_id uuid,p_evidencia text)
 RETURNS public.campana_qa_autorizaciones LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.campana_qa_autorizaciones;
BEGIN
 PERFORM public._v5_exigir_admin();
 IF p_id IS NULL OR coalesce(length(btrim(p_evidencia)),0)<5 THEN RAISE EXCEPTION 'QA_EVIDENCIA_INVALIDA'; END IF;
 SELECT * INTO q FROM public.campana_qa_autorizaciones WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'QA_INEXISTENTE'; END IF;
 IF q.estado<>'vigente' THEN RAISE EXCEPTION 'QA_YA_CERRADA'; END IF;
 IF q.expira_at<=now() THEN RAISE EXCEPTION 'QA_VENCIDA'; END IF;
 UPDATE public.campana_qa_autorizaciones SET estado='revocada',revocado_at=now(),revocado_por=auth.uid(),motivo_revocacion=btrim(p_evidencia)
 WHERE id=q.id RETURNING * INTO q;
 PERFORM public._v5_limpiar_alcance_qa(q.campana_id,q.kommo_contact_id);
 RETURN q;
END $$;

-- La huella distingue consentimiento comercial de autorización QA; cualquier cambio invalida aprobación.
CREATE OR REPLACE FUNCTION public._v5_huella_audiencia(p_campana uuid,p_revision integer) RETURNS text LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT md5(coalesce(string_agg(cliente_id::text||'|'||coalesce(kommo_contact_id::text,'')||'|'||coalesce(telefono,'')||'|'||
 coalesce(consentimiento_id::text,'')||'|'||coalesce(qa_autorizacion_id::text,''),',' ORDER BY cliente_id),''))
 FROM public.campana_destinatarios WHERE campana_id=p_campana AND campana_revision=p_revision $$;

CREATE OR REPLACE FUNCTION public.preparar_destinatarios_v5(p_id uuid,p_revision integer,p_clientes uuid[])
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE camp public.campanas; cid uuid; c public.clientes; k uuid; qa uuid; motivo text; n integer:=0; nclientes integer;
BEGIN
 PERFORM public._v5_exigir_admin();
 SELECT * INTO camp FROM public.campanas WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR camp.revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'CAMPAÑA_CAMBIO: vuelva a consultar'; END IF;
 IF camp.estado<>'en_revision' THEN RAISE EXCEPTION 'La audiencia se prepara en revisión'; END IF;
 IF coalesce(cardinality(p_clientes),0) NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'Audiencia vacía o demasiado grande'; END IF;
 IF EXISTS(SELECT 1 FROM public.campana_destinatarios WHERE campana_id=p_id AND campana_revision=p_revision) THEN RAISE EXCEPTION 'Audiencia ya preparada para esta revisión'; END IF;
 SELECT q.id INTO qa FROM public.campana_qa_autorizaciones q WHERE q.campana_id=p_id AND q.campana_revision=p_revision;
 IF qa IS NOT NULL THEN
  SELECT count(DISTINCT x) INTO nclientes FROM unnest(p_clientes) x;
  SELECT DISTINCT x INTO cid FROM unnest(p_clientes) x;
  IF nclientes<>1 OR NOT EXISTS(SELECT 1 FROM public.campana_qa_autorizaciones q WHERE q.id=qa AND q.cliente_id=cid) THEN RAISE EXCEPTION 'QA_AUDIENCIA_NO_EXCLUSIVA'; END IF;
  SELECT * INTO c FROM public.clientes WHERE id=cid;
  motivo:=public._v5_motivo_qa(qa,p_id,p_revision,cid,c.kommo_contact_id,c.telefono);
  INSERT INTO public.campana_destinatarios(campana_id,campana_revision,cliente_id,kommo_contact_id,telefono,qa_autorizacion_id,idempotencia,estado,motivo)
  VALUES(p_id,p_revision,cid,c.kommo_contact_id,c.telefono,qa,p_id||':'||p_revision||':'||cid,CASE WHEN motivo IS NULL THEN 'pendiente' ELSE 'excluido' END,motivo);
  RETURN CASE WHEN motivo IS NULL THEN 1 ELSE 0 END;
 END IF;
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
 FOR d IN SELECT * FROM public.campana_destinatarios WHERE campana_id=p_campana AND aprobacion_id=ap AND estado='pendiente'
  ORDER BY created_at,id FOR UPDATE SKIP LOCKED LOOP
  EXIT WHEN n>=least(greatest(p_limite,1),50);
  IF d.qa_autorizacion_id IS NOT NULL THEN
   motivo:=public._v5_motivo_qa(d.qa_autorizacion_id,d.campana_id,d.campana_revision,d.cliente_id,d.kommo_contact_id,d.telefono);
  ELSE
   motivo := public._v5_motivo_destinatario(d.cliente_id,d.kommo_contact_id,d.telefono,d.consentimiento_id,public._v5_segmentos(camp.contenido));
  END IF;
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

CREATE OR REPLACE FUNCTION public.confirmar_antes_de_envio_v5(p_dest uuid,p_token uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
#variable_conflict use_variable
DECLARE d public.campana_destinatarios; camp public.campanas; q public.campana_qa_autorizaciones; motivo text; n integer;
BEGIN
 SELECT * INTO d FROM public.campana_destinatarios WHERE id=p_dest FOR UPDATE;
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

CREATE OR REPLACE FUNCTION public.registrar_resultado_v5(p_dest uuid,p_token uuid,p_estado text,p_detalle jsonb)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.campana_destinatarios;
BEGIN
 IF p_estado NOT IN ('solicitud_aceptada','error_definitivo','incierto','pendiente') THEN RAISE EXCEPTION 'Resultado no permitido'; END IF;
 SELECT * INTO d FROM public.campana_destinatarios WHERE id=p_dest FOR UPDATE;
 IF NOT FOUND OR d.estado<>'procesando' OR d.claim_token IS DISTINCT FROM p_token THEN RETURN false; END IF;
 IF p_estado='pendiente' AND d.solicitado_at IS NOT NULL AND coalesce(p_detalle->>'no_recibido','')<>'true' THEN p_estado:='incierto'; END IF;
 -- QA nunca vuelve a pendiente: incluso un 429 o una no recepción acreditada consume su único intento.
 IF d.qa_autorizacion_id IS NOT NULL AND p_estado='pendiente' THEN p_estado:='error_definitivo'; END IF;
 UPDATE public.campana_destinatarios SET estado=p_estado,claim_token=NULL,resultado=resultado||jsonb_build_object('ultimo',coalesce(p_detalle,'{}'::jsonb),'at',now()),
  motivo=CASE WHEN p_estado IN ('error_definitivo','incierto') THEN coalesce(p_detalle->>'codigo',p_estado) ELSE motivo END,updated_at=now() WHERE id=d.id;
 IF d.qa_autorizacion_id IS NOT NULL THEN
  UPDATE public.campana_qa_autorizaciones SET resultado=p_estado WHERE id=d.qa_autorizacion_id AND destinatario_id=d.id;
 END IF;
 RETURN true;
END $$;

-- Los antiguos marcadores ya no pueden colarse como consentimiento comercial.
CREATE OR REPLACE FUNCTION public.registrar_consentimiento_v5(p_cliente uuid,p_revision integer,p_estado text,p_telefono text,p_origen text,p_evidencia text,p_texto_version text,p_ocurrido_at timestamptz)
 RETURNS public.consentimientos_promocionales LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cliente public.clientes; anterior public.consentimientos_promocionales; resultado public.consentimientos_promocionales;
BEGIN
 PERFORM public._v5_exigir_admin();
 IF upper(btrim(coalesce(p_origen,'')))='AUTORIZACION QA PRUEBA UNICA' OR upper(btrim(coalesce(p_texto_version,'')))='QA-PRUEBA-UNICA' THEN RAISE EXCEPTION 'QA_SEPARADA_DEL_CONSENTIMIENTO'; END IF;
 SELECT * INTO cliente FROM public.clientes WHERE id=p_cliente FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cliente inexistente'; END IF;
 SELECT * INTO anterior FROM public.consentimientos_promocionales WHERE cliente_id=p_cliente ORDER BY revision DESC LIMIT 1;
 IF p_revision IS DISTINCT FROM anterior.revision THEN RAISE EXCEPTION 'CONSENTIMIENTO_CAMBIO: vuelva a consultar'; END IF;
 IF p_estado IS NULL OR p_estado NOT IN ('otorgado','revocado') OR p_telefono IS NULL OR p_telefono !~ '^\+[1-9][0-9]{7,14}$'
 OR coalesce(length(btrim(p_origen)),0)<3 OR coalesce(length(btrim(p_evidencia)),0)<5 OR coalesce(length(btrim(p_texto_version)),0)<1
 OR p_ocurrido_at IS NULL OR p_ocurrido_at>now() OR p_ocurrido_at<coalesce(anterior.ocurrido_at,'-infinity'::timestamptz)
 THEN RAISE EXCEPTION 'Consentimiento o evidencia inválidos'; END IF;
 IF p_estado='otorgado' AND (NOT cliente.activo OR p_telefono IS DISTINCT FROM cliente.telefono) THEN RAISE EXCEPTION 'Cliente archivado o teléfono no coincidente'; END IF;
 IF p_estado='revocado' AND (anterior.id IS NULL OR p_telefono IS DISTINCT FROM anterior.telefono) THEN RAISE EXCEPTION 'No hay consentimiento de ese número para revocar'; END IF;
 INSERT INTO public.consentimientos_promocionales(cliente_id,revision,estado,telefono,origen,evidencia,texto_version,ocurrido_at)
 VALUES(p_cliente,coalesce(anterior.revision,0)+1,p_estado,p_telefono,upper(btrim(p_origen)),btrim(p_evidencia),upper(btrim(p_texto_version)),p_ocurrido_at) RETURNING * INTO resultado;
 RETURN resultado;
END $$;

-- Núcleo idempotente de BAJA: revoca comerciales de todas las fichas con el número y QA vigentes.
CREATE FUNCTION public._v5_revocar_baja(p_mensaje_id text,p_telefono text,p_contacto bigint,p_recibido_at timestamptz,p_evidencia text,p_actor uuid,p_origen text)
 RETURNS TABLE(resultado text,revocados integer,qa_revocadas integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; q record; n integer:=0; qn integer:=0; ins integer; previo public.consentimiento_bajas_v5;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 IF p_mensaje_id IS NULL OR length(btrim(p_mensaje_id)) NOT BETWEEN 1 AND 200 OR p_telefono IS NULL
  OR p_telefono!~'^\+[1-9][0-9]{7,14}$' OR p_recibido_at IS NULL OR coalesce(length(btrim(p_evidencia)),0)<5 THEN RAISE EXCEPTION 'BAJA_INVALIDA'; END IF;
 INSERT INTO public.consentimiento_bajas_v5(mensaje_id,telefono,kommo_contact_id,recibido_at,evidencia,registrado_por,origen)
 VALUES(btrim(p_mensaje_id),p_telefono,p_contacto,p_recibido_at,btrim(p_evidencia),p_actor,p_origen) ON CONFLICT(mensaje_id) DO NOTHING;
 GET DIAGNOSTICS ins=ROW_COUNT;
 IF ins=0 THEN
  SELECT * INTO previo FROM public.consentimiento_bajas_v5 WHERE mensaje_id=btrim(p_mensaje_id);
  RETURN QUERY SELECT 'duplicado'::text,previo.revocados,previo.qa_revocadas; RETURN;
 END IF;
 FOR q IN SELECT x.campana_id,x.kommo_contact_id FROM public.campana_qa_autorizaciones x WHERE x.telefono=p_telefono AND x.estado='vigente' AND x.expira_at>now() LOOP
  PERFORM public._v5_limpiar_alcance_qa(q.campana_id,q.kommo_contact_id);
 END LOOP;
 UPDATE public.campana_qa_autorizaciones SET estado='revocada',revocado_at=now(),revocado_por=p_actor,motivo_revocacion=btrim(p_evidencia)
 WHERE telefono=p_telefono AND estado='vigente' AND expira_at>now();
 GET DIAGNOSTICS qn=ROW_COUNT;
 FOR r IN SELECT c.id FROM public.clientes c WHERE EXISTS(SELECT 1 FROM public.consentimientos_promocionales k WHERE k.cliente_id=c.id AND k.telefono=p_telefono)
  ORDER BY c.id FOR UPDATE OF c LOOP
  INSERT INTO public.consentimientos_promocionales(cliente_id,revision,estado,telefono,origen,evidencia,texto_version,ocurrido_at,registrado_por)
  SELECT u.cliente_id,u.revision+1,'revocado',u.telefono,p_origen,btrim(p_evidencia),'BAJA',least(now(),greatest(p_recibido_at,u.ocurrido_at)),p_actor
  FROM (SELECT * FROM public.consentimientos_promocionales WHERE cliente_id=r.id ORDER BY revision DESC LIMIT 1) u
  WHERE u.estado='otorgado' AND u.telefono=p_telefono;
  GET DIAGNOSTICS ins=ROW_COUNT; n:=n+ins;
 END LOOP;
 UPDATE public.consentimiento_bajas_v5 SET resultado=CASE WHEN n+qn>0 THEN 'revocado' ELSE 'sin_consentimiento' END,revocados=n,qa_revocadas=qn WHERE mensaje_id=btrim(p_mensaje_id);
 RETURN QUERY SELECT CASE WHEN n+qn>0 THEN 'revocado' ELSE 'sin_consentimiento' END,n,qn;
END $$;
REVOKE ALL ON FUNCTION public._v5_revocar_baja(text,text,bigint,timestamptz,text,uuid,text) FROM public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.revocar_por_baja_v5(p_mensaje_id text,p_telefono text,p_contacto bigint,p_recibido_at timestamptz)
 RETURNS TABLE(resultado text,revocados integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 RETURN QUERY SELECT r.resultado,r.revocados FROM public._v5_revocar_baja(p_mensaje_id,p_telefono,p_contacto,p_recibido_at,
 'RESPUESTA BAJA MENSAJE '||btrim(p_mensaje_id),'00000000-0000-0000-0000-000000000000','KOMMO_BAJA') r;
END $$;

CREATE FUNCTION public.registrar_baja_administrativa_v5(p_mensaje_id text,p_telefono text,p_contacto bigint,p_recibido_at timestamptz,p_evidencia text)
 RETURNS TABLE(resultado text,revocados integer,qa_revocadas integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public._v5_exigir_admin();
 IF p_recibido_at IS NULL OR p_recibido_at>now() THEN RAISE EXCEPTION 'BAJA_FECHA_INVALIDA'; END IF;
 RETURN QUERY SELECT r.resultado,r.revocados,r.qa_revocadas FROM public._v5_revocar_baja(p_mensaje_id,p_telefono,p_contacto,p_recibido_at,p_evidencia,auth.uid(),'KOMMO_BAJA_ADMIN') r;
END $$;

REVOKE ALL ON FUNCTION public.registrar_autorizacion_qa_v5(uuid,uuid,integer,bigint,text,text,timestamptz,timestamptz),
 public.listar_autorizaciones_qa_v5(uuid),public.revocar_autorizacion_qa_v5(uuid,text),
 public.registrar_baja_administrativa_v5(text,text,bigint,timestamptz,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.registrar_autorizacion_qa_v5(uuid,uuid,integer,bigint,text,text,timestamptz,timestamptz),
 public.listar_autorizaciones_qa_v5(uuid),public.revocar_autorizacion_qa_v5(uuid,text),
 public.registrar_baja_administrativa_v5(text,text,bigint,timestamptz,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.revocar_por_baja_v5(text,text,bigint,timestamptz) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.revocar_por_baja_v5(text,text,bigint,timestamptz) TO service_role;
REVOKE ALL ON FUNCTION public.registrar_consentimiento_v5(uuid,integer,text,text,text,text,text,timestamptz) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.registrar_consentimiento_v5(uuid,integer,text,text,text,text,text,timestamptz) TO authenticated,service_role;
