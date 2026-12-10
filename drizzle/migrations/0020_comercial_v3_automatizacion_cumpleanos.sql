ALTER TABLE public.cliente_cumpleanos
  ADD COLUMN origen text NOT NULL DEFAULT 'manual',
  ADD COLUMN solicitud_id uuid REFERENCES public.cumpleanos_solicitudes(id) ON DELETE SET NULL,
  ADD CONSTRAINT cliente_cumpleanos_origen_check CHECK (origen IN ('manual','whatsapp','corregido'));

ALTER TABLE public.cumpleanos_solicitudes
  ADD COLUMN origen text NOT NULL DEFAULT 'prueba',
  ADD COLUMN outbox_id uuid REFERENCES public.kommo_devolucion_outbox(id) ON DELETE SET NULL,
  ADD CONSTRAINT cumpleanos_solicitudes_origen_check CHECK (origen IN ('prueba','devolucion'));
CREATE UNIQUE INDEX cumpleanos_solicitudes_outbox_unica ON public.cumpleanos_solicitudes (outbox_id) WHERE outbox_id IS NOT NULL;

CREATE FUNCTION public.fn_cumpleanos_origen_correccion() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (NEW.dia, NEW.mes) IS DISTINCT FROM (OLD.dia, OLD.mes) AND OLD.origen IN ('whatsapp','corregido') THEN
    NEW.origen := 'corregido';
  ELSIF NEW.origen IS DISTINCT FROM OLD.origen THEN
    NEW.origen := OLD.origen;
  END IF;
  NEW.solicitud_id := OLD.solicitud_id;
  RETURN NEW;
END $$;
CREATE TRIGGER cumpleanos_origen_correccion BEFORE UPDATE ON public.cliente_cumpleanos
  FOR EACH ROW EXECUTE FUNCTION public.fn_cumpleanos_origen_correccion();

CREATE OR REPLACE FUNCTION public.cumpleanos_solicitud_consumir(p_id uuid, p_actor uuid, p_dia integer, p_mes integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; c record; insertado uuid; max_dia integer;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN RETURN jsonb_build_object('ok',false,'code','no_autorizado'); END IF;
  SELECT * INTO s FROM public.cumpleanos_solicitudes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','no_encontrada'); END IF;
  IF s.estado = 'confirmada' THEN RETURN jsonb_build_object('ok',false,'code','ya_consumida'); END IF;
  IF s.estado <> 'respuesta_candidata' THEN RETURN jsonb_build_object('ok',false,'code','estado_cambiado','estado',s.estado); END IF;
  IF s.respuesta_dia IS DISTINCT FROM p_dia::smallint OR s.respuesta_mes IS DISTINCT FROM p_mes::smallint THEN RETURN jsonb_build_object('ok',false,'code','fecha_no_coincide'); END IF;
  IF s.vence_at <= now() THEN
    UPDATE public.cumpleanos_solicitudes SET estado = 'vencida', cerrado_at = now(), cerrado_por = p_actor, updated_at = now(), resultado = resultado || jsonb_build_object('code','vencida') WHERE id = p_id;
    RETURN jsonb_build_object('ok',false,'code','vencida');
  END IF;
  IF p_mes IS NULL OR p_dia IS NULL OR p_mes < 1 OR p_mes > 12 THEN RETURN jsonb_build_object('ok',false,'code','fecha_invalida'); END IF;
  max_dia := CASE p_mes WHEN 2 THEN 29 WHEN 4 THEN 30 WHEN 6 THEN 30 WHEN 9 THEN 30 WHEN 11 THEN 30 ELSE 31 END;
  IF p_dia < 1 OR p_dia > max_dia THEN RETURN jsonb_build_object('ok',false,'code','fecha_invalida'); END IF;
  SELECT activo, kommo_contact_id INTO c FROM public.clientes WHERE id = s.cliente_id FOR SHARE;
  IF NOT FOUND OR NOT c.activo OR c.kommo_contact_id IS DISTINCT FROM s.kommo_contact_id THEN
    UPDATE public.cumpleanos_solicitudes SET estado = 'rechazada', cerrado_at = now(), cerrado_por = p_actor, updated_at = now(), resultado = resultado || jsonb_build_object('code','identidad_inconsistente') WHERE id = p_id;
    RETURN jsonb_build_object('ok',false,'code','identidad_inconsistente');
  END IF;
  INSERT INTO public.cliente_cumpleanos (cliente_id, dia, mes, actualizado_por, origen, solicitud_id)
  VALUES (s.cliente_id, p_dia, p_mes, p_actor, 'whatsapp', s.id) ON CONFLICT (cliente_id) DO NOTHING RETURNING cliente_id INTO insertado;
  IF insertado IS NULL THEN
    UPDATE public.cumpleanos_solicitudes SET estado = 'rechazada', cerrado_at = now(), cerrado_por = p_actor, updated_at = now(), resultado = resultado || jsonb_build_object('code','cumpleanos_existente') WHERE id = p_id;
    RETURN jsonb_build_object('ok',false,'code','cumpleanos_existente');
  END IF;
  UPDATE public.cumpleanos_solicitudes SET estado = 'confirmada', cerrado_at = now(), cerrado_por = p_actor, updated_at = now(), resultado = resultado || jsonb_build_object('code','confirmada') WHERE id = p_id;
  RETURN jsonb_build_object('ok',true,'code','confirmada');
END $$;
REVOKE ALL ON FUNCTION public.cumpleanos_solicitud_consumir(uuid,uuid,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cumpleanos_solicitud_consumir(uuid,uuid,integer,integer) TO service_role;

-- Crea como máximo una solicitud por devolución confirmada. Deriva cliente/contacto/Lead del contrato; nunca los acepta del llamador.
CREATE FUNCTION public.cumpleanos_solicitud_desde_devolucion(p_outbox uuid, p_actor uuid, p_vigencia_horas integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o record; k record; r jsonb; activos integer;
BEGIN
  IF p_actor IS NULL OR NOT public.has_role(p_actor, 'admin'::public.app_role) THEN RETURN jsonb_build_object('ok',false,'code','no_autorizado'); END IF;
  SELECT * INTO o FROM public.kommo_devolucion_outbox WHERE id = p_outbox FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','no_encontrada'); END IF;
  IF o.estado <> 'etapa_confirmada' THEN RETURN jsonb_build_object('ok',false,'code','devolucion_no_confirmada'); END IF;
  IF EXISTS (SELECT 1 FROM public.cumpleanos_solicitudes WHERE outbox_id = p_outbox) THEN RETURN jsonb_build_object('ok',false,'code','ya_generada'); END IF;
  SELECT count(*) INTO activos FROM public.alquileres WHERE numero_contrato = o.numero_contrato AND estado <> 'anulado';
  IF activos = 0 THEN RETURN jsonb_build_object('ok',false,'code','contrato_anulado'); END IF;
  SELECT ct.cliente_id, cl.kommo_contact_id INTO k FROM public.contratos ct JOIN public.clientes cl ON cl.id = ct.cliente_id WHERE ct.numero_contrato = o.numero_contrato;
  IF NOT FOUND OR k.kommo_contact_id IS NULL THEN RETURN jsonb_build_object('ok',false,'code','cliente_sin_contacto_kommo'); END IF;
  IF EXISTS (SELECT 1 FROM public.alquileres WHERE numero_contrato = o.numero_contrato AND estado <> 'anulado' AND kommo_lead_id IS DISTINCT FROM o.kommo_lead_id) THEN
    RETURN jsonb_build_object('ok',false,'code','lead_contrato_ambiguo'); END IF;
  r := public.cumpleanos_solicitud_crear(k.cliente_id, k.kommo_contact_id, o.kommo_lead_id, o.numero_contrato, p_actor, p_vigencia_horas);
  IF (r->>'ok')::boolean IS NOT TRUE THEN RETURN r; END IF;
  UPDATE public.cumpleanos_solicitudes SET origen = 'devolucion', outbox_id = p_outbox WHERE id = (r->>'id')::uuid;
  RETURN r || jsonb_build_object('cliente_id', k.cliente_id, 'kommo_contact_id', k.kommo_contact_id, 'kommo_lead_id', o.kommo_lead_id);
END $$;
REVOKE ALL ON FUNCTION public.cumpleanos_solicitud_desde_devolucion(uuid,uuid,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cumpleanos_solicitud_desde_devolucion(uuid,uuid,integer) TO service_role;