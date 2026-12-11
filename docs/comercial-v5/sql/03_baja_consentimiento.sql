-- Comercial V5 — Revocación de consentimiento promocional por respuesta «BAJA». PREPARADO, NO APLICADO.
-- Solo service_role (procesador inbound). Idempotente por mensaje de Kommo. Nunca otorga consentimiento,
-- nunca crea clientes ni toca Kommo. Revocar es la dirección segura: ante un número compartido se revocan
-- todos los consentimientos vigentes de ese número.
CREATE TABLE public.consentimiento_bajas_v5 (
 mensaje_id text PRIMARY KEY CHECK (length(btrim(mensaje_id)) BETWEEN 1 AND 200),
 telefono text NOT NULL, kommo_contact_id bigint, resultado text NOT NULL DEFAULT 'procesando',
 revocados integer NOT NULL DEFAULT 0, recibido_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.consentimiento_bajas_v5 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.consentimiento_bajas_v5 FROM public, anon, authenticated;
GRANT ALL ON public.consentimiento_bajas_v5 TO service_role;

CREATE FUNCTION public.revocar_por_baja_v5(p_mensaje_id text,p_telefono text,p_contacto bigint,p_recibido_at timestamptz)
 RETURNS TABLE(resultado text, revocados integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; n integer := 0; ins integer; previo public.consentimiento_bajas_v5;
BEGIN
 IF p_mensaje_id IS NULL OR length(btrim(p_mensaje_id)) NOT BETWEEN 1 AND 200 OR p_telefono IS NULL
  OR p_telefono !~ '^\+[1-9][0-9]{7,14}$' OR p_recibido_at IS NULL THEN RAISE EXCEPTION 'BAJA_INVALIDA'; END IF;
 INSERT INTO public.consentimiento_bajas_v5(mensaje_id,telefono,kommo_contact_id,recibido_at)
  VALUES(btrim(p_mensaje_id),p_telefono,p_contacto,p_recibido_at) ON CONFLICT (mensaje_id) DO NOTHING;
 GET DIAGNOSTICS ins = ROW_COUNT;
 IF ins = 0 THEN
  SELECT * INTO previo FROM public.consentimiento_bajas_v5 WHERE mensaje_id=btrim(p_mensaje_id);
  RETURN QUERY SELECT 'duplicado'::text, previo.revocados; RETURN;
 END IF;
 FOR r IN SELECT c.id FROM public.clientes c WHERE EXISTS (SELECT 1 FROM public.consentimientos_promocionales k WHERE k.cliente_id=c.id AND k.telefono=p_telefono)
  ORDER BY c.id FOR UPDATE OF c LOOP
  INSERT INTO public.consentimientos_promocionales(cliente_id,revision,estado,telefono,origen,evidencia,texto_version,ocurrido_at,registrado_por)
  SELECT u.cliente_id,u.revision+1,'revocado',u.telefono,'KOMMO_BAJA','RESPUESTA BAJA MENSAJE '||btrim(p_mensaje_id),'BAJA',
         least(now(),greatest(p_recibido_at,u.ocurrido_at)),'00000000-0000-0000-0000-000000000000'
  FROM (SELECT * FROM public.consentimientos_promocionales WHERE cliente_id=r.id ORDER BY revision DESC LIMIT 1) u
  WHERE u.estado='otorgado' AND u.telefono=p_telefono;
  GET DIAGNOSTICS ins = ROW_COUNT; n := n + ins;
 END LOOP;
 UPDATE public.consentimiento_bajas_v5 SET resultado=CASE WHEN n>0 THEN 'revocado' ELSE 'sin_consentimiento' END, revocados=n WHERE mensaje_id=btrim(p_mensaje_id);
 RETURN QUERY SELECT CASE WHEN n>0 THEN 'revocado' ELSE 'sin_consentimiento' END, n;
END $$;
REVOKE ALL ON FUNCTION public.revocar_por_baja_v5(text,text,bigint,timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revocar_por_baja_v5(text,text,bigint,timestamptz) TO service_role;
