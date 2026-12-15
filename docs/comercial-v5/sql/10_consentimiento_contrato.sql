-- Comercial V5 · 10: consentimiento comercial otorgado por el cliente en la aceptación firmada del contrato.
-- Reutiliza el historial único de consentimiento (consentimientos_promocionales) que leen V3 y V5.
-- No concede nada por sí misma: solo registra cuando el personal activo que tomó la firma lo solicita
-- para un contrato recién firmado y con el texto exacto de una versión conocida.

-- Textos de autorización versionados e inmutables: una versión futura nunca altera lo que aceptó un cliente.
CREATE TABLE public.consentimiento_textos(
 version text PRIMARY KEY CHECK (version = upper(btrim(version)) AND length(version) BETWEEN 1 AND 60),
 texto text NOT NULL CHECK (length(btrim(texto)) >= 20),
 texto_sha256 text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.consentimiento_textos FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.consentimiento_textos TO service_role;
ALTER TABLE public.consentimiento_textos ENABLE ROW LEVEL SECURITY;
INSERT INTO public.consentimiento_textos(version, texto, texto_sha256)
SELECT v, t, encode(sha256(convert_to(t, 'UTF8')), 'hex') FROM (VALUES (
 'CONTRATO-WHATSAPP-V1',
 'Autorizo voluntariamente a Disfraces Julissa a enviarme promociones, novedades, beneficios y solicitudes de cumpleaños por WhatsApp a mi número registrado. Puedo retirar esta autorización en cualquier momento respondiendo BAJA.'
)) x(v, t);
CREATE TRIGGER v5_consentimiento_texto_inmutable BEFORE DELETE OR UPDATE ON public.consentimiento_textos
 FOR EACH ROW EXECUTE FUNCTION public.fn_v5_historial_inmutable();

-- Evidencia persistente de cada casilla marcada al firmar: una sola por contrato, nunca se edita ni se borra.
CREATE TABLE public.consentimiento_contrato_aceptaciones(
 id uuid PRIMARY KEY,
 numero_contrato text NOT NULL UNIQUE,
 cliente_id uuid NOT NULL,
 telefono text,
 texto_version text NOT NULL REFERENCES public.consentimiento_textos(version),
 texto text NOT NULL,
 texto_sha256 text NOT NULL,
 firma_at timestamptz NOT NULL,
 firma_por uuid NOT NULL,
 resultado text NOT NULL CHECK (resultado IN ('registrado','ya_vigente','bloqueado_baja','datos_no_autorizados','telefono_invalido','telefono_cambio','cliente_archivado')),
 consentimiento_id uuid REFERENCES public.consentimientos_promocionales(id),
 registrado_por uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((resultado IN ('registrado','ya_vigente')) = (consentimiento_id IS NOT NULL))
);
CREATE INDEX consentimiento_contrato_aceptaciones_cliente_idx ON public.consentimiento_contrato_aceptaciones(cliente_id, created_at DESC);
CREATE INDEX consentimiento_contrato_aceptaciones_consentimiento_idx ON public.consentimiento_contrato_aceptaciones(consentimiento_id);
REVOKE ALL ON public.consentimiento_contrato_aceptaciones FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.consentimiento_contrato_aceptaciones TO service_role;
ALTER TABLE public.consentimiento_contrato_aceptaciones ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER v5_consentimiento_contrato_inmutable BEFORE DELETE OR UPDATE ON public.consentimiento_contrato_aceptaciones
 FOR EACH ROW EXECUTE FUNCTION public.fn_v5_historial_inmutable();

CREATE FUNCTION public._v5_aceptacion_json(a public.consentimiento_contrato_aceptaciones, p_repetido boolean)
 RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT jsonb_build_object('id', a.id, 'numero_contrato', a.numero_contrato, 'resultado', a.resultado,
  'consentimiento_id', a.consentimiento_id, 'telefono', a.telefono, 'texto_version', a.texto_version,
  'firma_at', a.firma_at, 'created_at', a.created_at, 'repetido', p_repetido) $$;

-- Registro tras la firma. Solo el usuario activo que tomó la firma, dentro de los 30 minutos siguientes.
CREATE FUNCTION public.registrar_consentimiento_contrato_v5(p_numero_contrato text, p_texto_version text, p_texto text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 u uuid := auth.uid(); n text := btrim(p_numero_contrato);
 t public.consentimiento_textos; ct public.contratos; c public.clientes;
 previa public.consentimiento_contrato_aceptaciones; nueva public.consentimiento_contrato_aceptaciones;
 anterior public.consentimientos_promocionales;
 f_at timestamptz; f_por uuid; tel text; res text; cons uuid; ref uuid := gen_random_uuid();
BEGIN
 IF u IS NULL OR NOT public.is_active_staff(u) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
 IF n IS NULL OR length(n) NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'CONTRATO_INVALIDO'; END IF;
 SELECT * INTO t FROM public.consentimiento_textos WHERE version = upper(btrim(p_texto_version));
 IF NOT FOUND OR p_texto IS DISTINCT FROM t.texto THEN RAISE EXCEPTION 'TEXTO_NO_RECONOCIDO'; END IF;
 SELECT * INTO ct FROM public.contratos WHERE numero_contrato = n;
 IF NOT FOUND THEN RAISE EXCEPTION 'CONTRATO_INEXISTENTE'; END IF;
 -- Mismo orden de bloqueo que la BAJA: una BAJA simultánea se ve antes o después, nunca a medias.
 PERFORM pg_advisory_xact_lock(hashtextextended('campana_qa_singleton', 48));
 SELECT * INTO c FROM public.clientes WHERE id = ct.cliente_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'CONTRATO_INEXISTENTE'; END IF;
 SELECT * INTO previa FROM public.consentimiento_contrato_aceptaciones WHERE numero_contrato = n;
 IF FOUND THEN RETURN public._v5_aceptacion_json(previa, true); END IF;
 IF NOT EXISTS (SELECT 1 FROM public.alquileres a WHERE a.numero_contrato = n AND a.cliente_id = ct.cliente_id AND a.estado <> 'anulado') THEN
  RAISE EXCEPTION 'CONTRATO_ANULADO';
 END IF;
 SELECT a.firma_cliente_at, a.firma_cliente_by INTO f_at, f_por FROM public.alquileres a
  WHERE a.numero_contrato = n AND a.cliente_id = ct.cliente_id AND a.estado <> 'anulado'
   AND a.firma_cliente IS NOT NULL AND a.firma_cliente_at IS NOT NULL
  ORDER BY a.firma_cliente_at DESC LIMIT 1;
 IF f_at IS NULL THEN RAISE EXCEPTION 'FIRMA_PENDIENTE'; END IF;
 IF f_por IS DISTINCT FROM u THEN RAISE EXCEPTION 'FIRMA_DE_OTRO_USUARIO'; END IF;
 IF f_at < now() - interval '30 minutes' OR f_at > now() + interval '5 minutes' THEN RAISE EXCEPTION 'FUERA_DE_PLAZO'; END IF;

 tel := public._v5_normalizar_telefono(c.telefono);
 res := CASE
  WHEN NOT coalesce(c.activo, false) THEN 'cliente_archivado'
  WHEN c.acepta_datos_personales IS FALSE THEN 'datos_no_autorizados'
  WHEN tel IS NULL THEN 'telefono_invalido'
  WHEN ct.sellado_at IS NOT NULL AND NOT public._v5_mismo_telefono(ct.cliente_telefono_snapshot, c.telefono) THEN 'telefono_cambio'
  WHEN EXISTS (SELECT 1 FROM public.consentimiento_bajas_v5 b WHERE public._v5_mismo_telefono(b.telefono, c.telefono)) THEN 'bloqueado_baja'
 END;
 IF res IS NULL THEN
  SELECT * INTO anterior FROM public.consentimientos_promocionales WHERE cliente_id = c.id ORDER BY revision DESC LIMIT 1;
  IF anterior.estado = 'otorgado' AND public._v5_mismo_telefono(anterior.telefono, c.telefono) THEN
   res := 'ya_vigente'; cons := anterior.id;
  ELSE
   INSERT INTO public.consentimientos_promocionales(cliente_id, revision, estado, telefono, origen, evidencia, texto_version, ocurrido_at, registrado_por)
   VALUES (c.id, coalesce(anterior.revision, 0) + 1, 'otorgado', tel, 'ACEPTACIÓN DE CONTRATO DIGITAL',
    format('CONTRATO N° %s · FIRMA DE ACEPTACIÓN %s (HORA DE PERÚ) · CASILLA OPCIONAL MARCADA POR EL CLIENTE · REF. %s',
     n, to_char(f_at AT TIME ZONE 'America/Lima', 'DD/MM/YYYY HH24:MI'), ref),
    t.version, greatest(now(), coalesce(anterior.ocurrido_at, '-infinity'::timestamptz)), u)
   RETURNING id INTO cons;
   res := 'registrado';
  END IF;
 END IF;
 INSERT INTO public.consentimiento_contrato_aceptaciones(id, numero_contrato, cliente_id, telefono, texto_version, texto, texto_sha256, firma_at, firma_por, resultado, consentimiento_id, registrado_por)
 VALUES (ref, n, c.id, tel, t.version, t.texto, t.texto_sha256, f_at, f_por, res, cons, u) RETURNING * INTO nueva;
 RETURN public._v5_aceptacion_json(nueva, false);
END $$;

-- Consulta administrativa para la ficha comercial.
CREATE FUNCTION public.listar_aceptaciones_contrato_v5(p_cliente uuid)
 RETURNS SETOF public.consentimiento_contrato_aceptaciones LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 PERFORM public._v5_exigir_admin();
 RETURN QUERY SELECT * FROM public.consentimiento_contrato_aceptaciones WHERE cliente_id = p_cliente ORDER BY created_at DESC LIMIT 50;
END $$;

-- Constancia para el PDF: solo existe si la casilla produjo una autorización efectiva en ese contrato.
CREATE FUNCTION public.constancia_consentimiento_contrato_v5(p_numero_contrato text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_active_staff(auth.uid()) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
 SELECT jsonb_build_object('texto_version', a.texto_version, 'firma_at', a.firma_at) INTO r
 FROM public.consentimiento_contrato_aceptaciones a
 WHERE a.numero_contrato = btrim(p_numero_contrato) AND a.resultado IN ('registrado','ya_vigente');
 RETURN r;
END $$;

REVOKE ALL ON FUNCTION public._v5_aceptacion_json(public.consentimiento_contrato_aceptaciones, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.registrar_consentimiento_contrato_v5(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.listar_aceptaciones_contrato_v5(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.constancia_consentimiento_contrato_v5(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._v5_aceptacion_json(public.consentimiento_contrato_aceptaciones, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.registrar_consentimiento_contrato_v5(text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.listar_aceptaciones_contrato_v5(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.constancia_consentimiento_contrato_v5(text) TO authenticated, service_role;
