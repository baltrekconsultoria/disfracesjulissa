-- PREPARADO, NO APLICADO. Solo mediante lov_database--migration tras autorización productiva.
-- No colas, aprobaciones, cron, Kommo ni envíos. No backfill de consentimiento.
CREATE TABLE public.campanas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 contenido jsonb NOT NULL,
 promocion_id uuid REFERENCES public.promociones(id),
 estado text NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','cancelada','archivada')),
 revision integer NOT NULL DEFAULT 1,
 created_by uuid NOT NULL DEFAULT auth.uid(), updated_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX campanas_promocion_idx ON public.campanas(promocion_id);
CREATE INDEX campanas_created_by_idx ON public.campanas(created_by, created_at DESC);
CREATE INDEX campanas_updated_by_idx ON public.campanas(updated_by);
CREATE INDEX campanas_updated_idx ON public.campanas(updated_at DESC, id);
CREATE TABLE public.campana_cambios (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campana_id uuid NOT NULL REFERENCES public.campanas(id),
 antes jsonb, despues jsonb NOT NULL, user_id uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX campana_cambios_campana_idx ON public.campana_cambios(campana_id, created_at DESC);
CREATE INDEX campana_cambios_user_idx ON public.campana_cambios(user_id);
CREATE TABLE public.consentimientos_promocionales (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cliente_id uuid NOT NULL REFERENCES public.clientes(id),
 revision integer NOT NULL, estado text NOT NULL CHECK (estado IN ('otorgado','revocado')),
 telefono text NOT NULL, canal text NOT NULL DEFAULT 'whatsapp' CHECK (canal='whatsapp'),
 finalidad text NOT NULL DEFAULT 'promociones' CHECK (finalidad='promociones'),
 origen text NOT NULL, evidencia text NOT NULL, texto_version text NOT NULL,
 ocurrido_at timestamptz NOT NULL, registrado_por uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(cliente_id, revision)
);
CREATE INDEX consentimientos_registrado_idx ON public.consentimientos_promocionales(registrado_por);
-- UNIQUE(cliente_id, revision) also supports latest-record lookup by client.
GRANT SELECT ON public.campanas, public.campana_cambios, public.consentimientos_promocionales TO authenticated;
GRANT ALL ON public.campanas, public.campana_cambios, public.consentimientos_promocionales TO service_role;
ALTER TABLE public.campanas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campana_cambios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consentimientos_promocionales ENABLE ROW LEVEL SECURITY;
CREATE POLICY campanas_admin_read ON public.campanas FOR SELECT TO authenticated
 USING ((select public.has_role((select auth.uid()), 'admin')) AND (select public.is_active_staff((select auth.uid()))));
CREATE POLICY campana_cambios_admin_read ON public.campana_cambios FOR SELECT TO authenticated
 USING ((select public.has_role((select auth.uid()), 'admin')) AND (select public.is_active_staff((select auth.uid()))));
CREATE POLICY consentimientos_admin_read ON public.consentimientos_promocionales FOR SELECT TO authenticated
 USING ((select public.has_role((select auth.uid()), 'admin')) AND (select public.is_active_staff((select auth.uid()))));

CREATE FUNCTION public._v5_exigir_admin() RETURNS void LANGUAGE plpgsql STABLE SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') OR NOT public.is_active_staff(auth.uid()) THEN
  RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501';
 END IF;
END $$;
REVOKE ALL ON FUNCTION public._v5_exigir_admin() FROM public, anon, authenticated;

CREATE FUNCTION public._v5_validar_contenido(p jsonb) RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE d date; h date; s text;
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR coalesce(length(btrim(p->>'nombre')),0) NOT BETWEEN 1 AND 120
 OR coalesce(length(btrim(p->>'objetivo')),0) NOT BETWEEN 1 AND 250
 OR coalesce(p->>'estado','')<>'borrador'
 OR jsonb_typeof(p->'segmentos') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'meses') IS DISTINCT FROM 'array'
 OR coalesce(length(p->>'descripcion'),0)>2000 OR coalesce(length(p->>'mensaje'),0)>4000
 OR coalesce(length(p->>'plantilla'),0)>120 THEN RAISE EXCEPTION 'Borrador inválido'; END IF;
 IF coalesce(p->>'desde','') !~ '^\d{4}-\d{2}-\d{2}$' OR coalesce(p->>'hasta','') !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Vigencia inválida'; END IF;
 d := (p->>'desde')::date; h := (p->>'hasta')::date;
 IF d>h THEN RAISE EXCEPTION 'Vigencia inválida'; END IF;
 IF coalesce(p->>'programacion','')<>'' THEN
  PERFORM (p->>'programacion')::timestamp;
  IF (p->>'programacion')::date NOT BETWEEN d AND h THEN RAISE EXCEPTION 'Programación fuera de vigencia'; END IF;
 END IF;
 FOR s IN SELECT jsonb_array_elements_text(p->'segmentos') LOOP
  IF s NOT IN ('vip','frecuente','regular','nuevo','ocasional','inactivo','sin_operaciones') THEN RAISE EXCEPTION 'Segmento inválido'; END IF;
 END LOOP;
 FOR s IN SELECT jsonb_array_elements_text(p->'meses') LOOP
  IF s !~ '^(1[0-2]|[1-9])$' THEN RAISE EXCEPTION 'Mes inválido'; END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._v5_validar_contenido(jsonb) FROM public, anon, authenticated;

CREATE FUNCTION public.fn_v5_campana_historial() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 INSERT INTO public.campana_cambios(campana_id,antes,despues,user_id)
 VALUES(NEW.id, CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,to_jsonb(NEW),auth.uid());
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fn_v5_campana_historial() FROM public, anon, authenticated;
CREATE TRIGGER v5_campana_historial AFTER INSERT OR UPDATE ON public.campanas FOR EACH ROW EXECUTE FUNCTION public.fn_v5_campana_historial();

CREATE FUNCTION public.guardar_campana_v5(p_id uuid,p_contenido jsonb,p_revision integer,p_estado text DEFAULT 'borrador')
 RETURNS public.campanas LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actual public.campanas; resultado public.campanas; promo uuid; v_contenido jsonb;
BEGIN
 PERFORM public._v5_exigir_admin();
 IF p_id IS NULL OR p_estado IS NULL OR p_estado NOT IN ('borrador','cancelada','archivada') THEN RAISE EXCEPTION 'Estado no permitido'; END IF;
 PERFORM public._v5_validar_contenido(p_contenido);
 -- Serialize same-id creates/edits; stale revisions never overwrite another administrator.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 5));
 SELECT * INTO actual FROM public.campanas WHERE id=p_id FOR UPDATE;
 IF FOUND THEN
  IF p_revision IS DISTINCT FROM actual.revision THEN RAISE EXCEPTION 'CAMPAÑA_CAMBIO: vuelva a consultar'; END IF;
  IF actual.estado='archivada' OR (actual.estado='cancelada' AND p_estado<>'archivada') THEN RAISE EXCEPTION 'Campaña cerrada'; END IF;
  IF p_estado<>'borrador' AND p_contenido IS DISTINCT FROM actual.contenido THEN RAISE EXCEPTION 'No edite al cerrar'; END IF;
 ELSE
  IF p_revision IS NOT NULL OR p_estado<>'borrador' THEN RAISE EXCEPTION 'Campaña inexistente o revisión inválida'; END IF;
 END IF;
 promo := nullif(p_contenido->'promocion'->>'id','')::uuid;
 -- Store snapshot selected by the administrator; it is NOT proof of current V4 eligibility.
 v_contenido := p_contenido || jsonb_build_object('id',p_id,'nombre',upper(btrim(p_contenido->>'nombre')),'objetivo',upper(btrim(p_contenido->>'objetivo')),
  'descripcion',upper(coalesce(p_contenido->>'descripcion','')),'mensaje',upper(coalesce(p_contenido->>'mensaje','')),'plantilla',upper(coalesce(p_contenido->>'plantilla','')));
 IF actual.id IS NULL THEN
  INSERT INTO public.campanas(id,contenido,promocion_id) VALUES(p_id,v_contenido,promo) RETURNING * INTO resultado;
 ELSE
  UPDATE public.campanas SET contenido=v_contenido, promocion_id=promo, estado=p_estado, revision=actual.revision+1,updated_by=auth.uid(),updated_at=now() WHERE id=p_id RETURNING * INTO resultado;
 END IF;
 RETURN resultado;
END $$;
CREATE FUNCTION public.listar_campanas_v5() RETURNS SETOF public.campanas LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM public._v5_exigir_admin(); RETURN QUERY SELECT * FROM public.campanas ORDER BY updated_at DESC,id; END $$;

CREATE FUNCTION public.registrar_consentimiento_v5(p_cliente uuid,p_revision integer,p_estado text,p_telefono text,p_origen text,p_evidencia text,p_texto_version text,p_ocurrido_at timestamptz)
 RETURNS public.consentimientos_promocionales LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cliente public.clientes; anterior public.consentimientos_promocionales; resultado public.consentimientos_promocionales;
BEGIN
 PERFORM public._v5_exigir_admin();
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
CREATE FUNCTION public.fn_v5_historial_inmutable() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN RAISE EXCEPTION 'Historial inmutable'; END $$;
REVOKE ALL ON FUNCTION public.fn_v5_historial_inmutable() FROM public, anon, authenticated;
CREATE TRIGGER v5_consentimiento_inmutable BEFORE UPDATE OR DELETE ON public.consentimientos_promocionales FOR EACH ROW EXECUTE FUNCTION public.fn_v5_historial_inmutable();
CREATE TRIGGER v5_cambios_inmutables BEFORE UPDATE OR DELETE ON public.campana_cambios FOR EACH ROW EXECUTE FUNCTION public.fn_v5_historial_inmutable();
REVOKE ALL ON FUNCTION public.guardar_campana_v5(uuid,jsonb,integer,text), public.listar_campanas_v5(), public.registrar_consentimiento_v5(uuid,integer,text,text,text,text,text,timestamptz) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.guardar_campana_v5(uuid,jsonb,integer,text), public.listar_campanas_v5(), public.registrar_consentimiento_v5(uuid,integer,text,text,text,text,text,timestamptz) TO authenticated,service_role;

CREATE FUNCTION public.listar_consentimientos_v5(p_cliente uuid) RETURNS SETOF public.consentimientos_promocionales LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM public._v5_exigir_admin(); RETURN QUERY SELECT * FROM public.consentimientos_promocionales WHERE cliente_id=p_cliente ORDER BY revision DESC LIMIT 50; END $$;
REVOKE ALL ON FUNCTION public.listar_consentimientos_v5(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.listar_consentimientos_v5(uuid) TO authenticated,service_role;
