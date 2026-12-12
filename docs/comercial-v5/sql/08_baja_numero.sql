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
