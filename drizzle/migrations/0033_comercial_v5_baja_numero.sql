-- V5: una BAJA verificada bloquea el número en elegibilidad comercial, incluso sin consentimiento previo.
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
 IF EXISTS(SELECT 1 FROM public.consentimiento_bajas_v5 b WHERE public._v5_mismo_telefono(b.telefono,c.telefono)) THEN RETURN 'baja'; END IF;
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

-- Una referencia ya usada por otro número no acredita su BAJA.
CREATE OR REPLACE FUNCTION public._v5_revocar_baja(p_mensaje_id text,p_telefono text,p_contacto bigint,p_recibido_at timestamptz,p_evidencia text,p_actor uuid,p_origen text)
 RETURNS TABLE(resultado text,revocados integer,qa_revocadas integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; q record; n integer:=0; qn integer:=0; ins integer; previo public.consentimiento_bajas_v5;
BEGIN
 p_telefono:=public._v5_normalizar_telefono(p_telefono);
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 IF p_mensaje_id IS NULL OR length(btrim(p_mensaje_id)) NOT BETWEEN 1 AND 200 OR p_telefono IS NULL
  OR p_telefono!~'^\+[1-9][0-9]{7,14}$' OR p_recibido_at IS NULL OR coalesce(length(btrim(p_evidencia)),0)<5 THEN RAISE EXCEPTION 'BAJA_INVALIDA'; END IF;
 INSERT INTO public.consentimiento_bajas_v5(mensaje_id,telefono,kommo_contact_id,recibido_at,evidencia,registrado_por,origen)
 VALUES(btrim(p_mensaje_id),p_telefono,p_contacto,p_recibido_at,btrim(p_evidencia),p_actor,p_origen) ON CONFLICT(mensaje_id) DO NOTHING;
 GET DIAGNOSTICS ins=ROW_COUNT;
 IF ins=0 THEN
  SELECT * INTO previo FROM public.consentimiento_bajas_v5 WHERE mensaje_id=btrim(p_mensaje_id);
  IF NOT public._v5_mismo_telefono(previo.telefono,p_telefono) THEN RAISE EXCEPTION 'BAJA_REFERENCIA_OTRO_TELEFONO'; END IF;
  RETURN QUERY SELECT 'duplicado'::text,previo.revocados,previo.qa_revocadas; RETURN;
 END IF;
 FOR q IN SELECT x.campana_id,x.kommo_contact_id FROM public.campana_qa_autorizaciones x WHERE public._v5_mismo_telefono(x.telefono,p_telefono) AND x.estado='vigente' AND x.expira_at>now() LOOP
  PERFORM public._v5_limpiar_alcance_qa(q.campana_id,q.kommo_contact_id);
 END LOOP;
 UPDATE public.campana_qa_autorizaciones SET estado='revocada',revocado_at=now(),revocado_por=p_actor,motivo_revocacion=btrim(p_evidencia)
 WHERE public._v5_mismo_telefono(telefono,p_telefono) AND estado='vigente' AND expira_at>now();
 GET DIAGNOSTICS qn=ROW_COUNT;
 FOR r IN SELECT c.id FROM public.clientes c WHERE EXISTS(SELECT 1 FROM public.consentimientos_promocionales k WHERE k.cliente_id=c.id AND public._v5_mismo_telefono(k.telefono,p_telefono))
  ORDER BY c.id FOR UPDATE OF c LOOP
  INSERT INTO public.consentimientos_promocionales(cliente_id,revision,estado,telefono,origen,evidencia,texto_version,ocurrido_at,registrado_por)
  SELECT u.cliente_id,u.revision+1,'revocado',u.telefono,p_origen,btrim(p_evidencia),'BAJA',least(now(),greatest(p_recibido_at,u.ocurrido_at)),p_actor
  FROM (SELECT * FROM public.consentimientos_promocionales WHERE cliente_id=r.id ORDER BY revision DESC LIMIT 1) u
  WHERE u.estado='otorgado' AND public._v5_mismo_telefono(u.telefono,p_telefono);
  GET DIAGNOSTICS ins=ROW_COUNT; n:=n+ins;
 END LOOP;
 UPDATE public.consentimiento_bajas_v5 SET resultado=CASE WHEN n+qn>0 THEN 'revocado' ELSE 'sin_consentimiento' END,revocados=n,qa_revocadas=qn WHERE mensaje_id=btrim(p_mensaje_id);
 RETURN QUERY SELECT CASE WHEN n+qn>0 THEN 'revocado' ELSE 'sin_consentimiento' END,n,qn;
END $$;

-- Sólo IDs de clientes activos; la tabla de BAJA permanece privada.
CREATE FUNCTION public.clientes_con_baja_v5() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE ids uuid[];
BEGIN
 PERFORM public._v5_exigir_admin();
 SELECT coalesce(array_agg(c.id ORDER BY c.id), ARRAY[]::uuid[]) INTO ids
 FROM public.clientes c WHERE c.activo AND EXISTS
  (SELECT 1 FROM public.consentimiento_bajas_v5 b WHERE public._v5_mismo_telefono(b.telefono,c.telefono));
 RETURN ids;
END $$;
REVOKE ALL ON FUNCTION public.clientes_con_baja_v5() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clientes_con_baja_v5() TO authenticated;


-- Revalidación de BAJA después del consumo y antes de cualquier llamada externa.
-- No revierte el consumo ni pretende cancelar una solicitud ya enviada.
CREATE FUNCTION public.verificar_antes_lanzamiento_qa_v5(p_proceso uuid,p_dest uuid,p_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton',48));
 RETURN EXISTS (
  SELECT 1 FROM public.campana_qa_procesamientos p
  JOIN public.campana_qa_ventanas w ON w.id=p.ventana_id
  JOIN public.campana_destinatarios d ON d.id=p.destinatario_id AND d.id=w.destinatario_id
  JOIN public.campana_qa_autorizaciones q ON q.id=d.qa_autorizacion_id AND q.id=w.qa_autorizacion_id
  WHERE p.id=p_proceso AND p.estado='consumido' AND p.revisado_at IS NULL
    AND d.id=p_dest AND d.estado='procesando' AND d.intentos=1
    AND d.claim_token=p_token AND w.claim_token=p_token
    AND w.estado='consumida' AND q.estado='consumida'
    AND w.expira_at>clock_timestamp() AND q.expira_at>clock_timestamp()
    AND NOT EXISTS (SELECT 1 FROM public.consentimiento_bajas_v5 b
      WHERE public._v5_mismo_telefono(b.telefono,d.telefono))
 );
END $$;
REVOKE ALL ON FUNCTION public.verificar_antes_lanzamiento_qa_v5(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verificar_antes_lanzamiento_qa_v5(uuid,uuid,uuid) TO service_role;
