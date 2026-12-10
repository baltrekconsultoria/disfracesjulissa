-- QA review only: no promotion-eligibility consumer is enabled.
CREATE TABLE public.consentimiento_comercial_secuencia (
 cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
 finalidad text NOT NULL, canal text NOT NULL, ultima_secuencia bigint NOT NULL DEFAULT 0,
 PRIMARY KEY(cliente_id,finalidad,canal)
);
CREATE TABLE public.consentimiento_comercial_eventos (
 id uuid PRIMARY KEY, cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
 finalidad text NOT NULL, canal text NOT NULL, secuencia bigint NOT NULL,
 estado text NOT NULL CHECK (estado IN ('aceptado','revocado')),
 version text NOT NULL, evidencia text NOT NULL, origen text NOT NULL,
 actor uuid NOT NULL REFERENCES auth.users(id), registrado_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cliente_id,finalidad,canal,secuencia),
 FOREIGN KEY(cliente_id,finalidad,canal) REFERENCES public.consentimiento_comercial_secuencia(cliente_id,finalidad,canal)
);
ALTER TABLE public.consentimiento_comercial_secuencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consentimiento_comercial_eventos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.consentimiento_comercial_secuencia,public.consentimiento_comercial_eventos FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.registrar_consentimiento_qa(p_id uuid,p_cliente uuid,p_finalidad text,p_canal text,p_estado text,p_version text,p_evidencia text,p_origen text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.consentimiento_comercial_eventos%ROWTYPE; v_seq bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_cliente IS NULL OR p_estado IS NULL OR p_estado NOT IN ('aceptado','revocado') OR
    coalesce(length(btrim(p_finalidad)),0) NOT BETWEEN 1 AND 80 OR coalesce(length(btrim(p_canal)),0) NOT BETWEEN 1 AND 80 OR
    coalesce(length(btrim(p_version)),0) NOT BETWEEN 1 AND 80 OR coalesce(length(btrim(p_evidencia)),0) NOT BETWEEN 1 AND 500 OR
    coalesce(length(btrim(p_origen)),0) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'Datos inválidos' USING ERRCODE='22023'; END IF;
 -- Locking the parent serializes against the customer deletion RPC.
 PERFORM 1 FROM public.clientes WHERE id=p_cliente FOR KEY SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cliente inexistente' USING ERRCODE='23503'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 SELECT * INTO e FROM public.consentimiento_comercial_eventos WHERE id=p_id;
 IF FOUND THEN
   IF (e.cliente_id,e.finalidad,e.canal,e.estado,e.version,e.evidencia,e.origen,e.actor)
      IS DISTINCT FROM (p_cliente,p_finalidad,p_canal,p_estado,p_version,p_evidencia,p_origen,auth.uid()) THEN
      RAISE EXCEPTION 'Idempotencia contradictoria' USING ERRCODE='23505';
   END IF;
   RETURN jsonb_build_object('secuencia',e.secuencia,'estado',e.estado,'duplicado',true);
 END IF;
 INSERT INTO public.consentimiento_comercial_secuencia(cliente_id,finalidad,canal) VALUES(p_cliente,p_finalidad,p_canal) ON CONFLICT DO NOTHING;
 UPDATE public.consentimiento_comercial_secuencia SET ultima_secuencia=ultima_secuencia+1
 WHERE cliente_id=p_cliente AND finalidad=p_finalidad AND canal=p_canal RETURNING ultima_secuencia INTO v_seq;
 INSERT INTO public.consentimiento_comercial_eventos(id,cliente_id,finalidad,canal,secuencia,estado,version,evidencia,origen,actor)
 VALUES(p_id,p_cliente,p_finalidad,p_canal,v_seq,p_estado,p_version,p_evidencia,p_origen,auth.uid());
 RETURN jsonb_build_object('secuencia',v_seq,'estado',p_estado,'duplicado',false);
END $$;
REVOKE ALL ON FUNCTION public.registrar_consentimiento_qa(uuid,uuid,text,text,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.registrar_consentimiento_qa(uuid,uuid,text,text,text,text,text,text) TO authenticated;

CREATE FUNCTION public.consultar_consentimiento_qa(p_cliente uuid,p_finalidad text,p_canal text)
RETURNS TABLE(secuencia bigint,estado text,version text,registrado_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT e.secuencia,e.estado,e.version,e.registrado_at FROM public.consentimiento_comercial_eventos e
 WHERE e.cliente_id=p_cliente AND e.finalidad=p_finalidad AND e.canal=p_canal ORDER BY e.secuencia DESC LIMIT 1;
END $$;
REVOKE ALL ON FUNCTION public.consultar_consentimiento_qa(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.consultar_consentimiento_qa(uuid,text,text) TO authenticated;
