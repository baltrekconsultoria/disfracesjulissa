-- Comercial V4 etapa 3 (NO aplicada en remoto; probada en PostgreSQL aislado). Aplicar después de 02.

-- 1) Contratos con beneficio: se bloquean solo los cambios que alteran importe, cliente o composición.
--    Firmas, estados, fechas, garantía, pagos y corrección de identidad (snapshots) siguen permitidos.
CREATE OR REPLACE FUNCTION public.fn_proteger_contrato_con_beneficio() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _num text := CASE WHEN TG_OP = 'DELETE' THEN OLD.numero_contrato ELSE NEW.numero_contrato END;
BEGIN
  IF current_setting('app.v4_rpc', true) = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  -- Los campos de beneficio solo los escribe crear_contrato_transaccional: sin ella no hay descuento sin uso consumido.
  IF TG_OP = 'INSERT' AND (NEW.importe_original IS NOT NULL OR NEW.descuento IS NOT NULL OR NEW.promocion_uso_id IS NOT NULL) THEN
    RAISE EXCEPTION 'DESCUENTO_SIN_BENEFICIO: el descuento solo se registra con la promoción consumida.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.importe_original, NEW.descuento, NEW.promocion_uso_id) IS DISTINCT FROM (OLD.importe_original, OLD.descuento, OLD.promocion_uso_id) THEN
    RAISE EXCEPTION 'DESCUENTO_SIN_BENEFICIO: el descuento solo se registra con la promoción consumida.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.promocion_usos u WHERE u.numero_contrato = _num AND u.estado <> 'restituido') THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'CONTRATO_CON_BENEFICIO: no se pueden añadir disfraces al contrato % porque tiene una promoción aplicada. Anule el contrato y cree uno nuevo.', _num USING ERRCODE = 'P0001';
  END IF;
  IF (NEW.total, NEW.importe_original, NEW.descuento, NEW.cliente_id, NEW.promocion_uso_id, NEW.numero_contrato, NEW.disfraz_id)
     IS DISTINCT FROM (OLD.total, OLD.importe_original, OLD.descuento, OLD.cliente_id, OLD.promocion_uso_id, OLD.numero_contrato, OLD.disfraz_id) THEN
    RAISE EXCEPTION 'CONTRATO_CON_BENEFICIO: el contrato % tiene una promoción aplicada; su importe, cliente y disfraces no se modifican. Anule el contrato y cree uno nuevo.', _num USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_proteger_contrato_con_beneficio BEFORE INSERT OR UPDATE ON public.alquileres FOR EACH ROW EXECUTE FUNCTION public.fn_proteger_contrato_con_beneficio();

CREATE OR REPLACE FUNCTION public.fn_proteger_titular_con_beneficio() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.cliente_id IS DISTINCT FROM OLD.cliente_id AND EXISTS (SELECT 1 FROM public.promocion_usos u WHERE u.numero_contrato = OLD.numero_contrato AND u.estado <> 'restituido') THEN
    RAISE EXCEPTION 'CONTRATO_CON_BENEFICIO: el titular del contrato % no puede cambiar porque tiene una promoción aplicada.', OLD.numero_contrato USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_proteger_titular_con_beneficio BEFORE UPDATE OF cliente_id ON public.contratos FOR EACH ROW EXECUTE FUNCTION public.fn_proteger_titular_con_beneficio();

-- 2) Borrado definitivo en UNA transacción. Bloquea al cliente con FOR UPDATE (espera a cualquier
--    crear_contrato_transaccional en curso, que lo tiene FOR SHARE) y rechaza sin borrar nada si existe
--    historial comercial o una operación Kommo en curso. No cambia ninguna política de retención.
CREATE OR REPLACE FUNCTION public.eliminar_cliente_definitivo(p_cliente uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _nums text[]; _ids uuid[]; _bloqueos text[] := '{}'; _r jsonb;
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'admin') THEN RAISE EXCEPTION 'Solo administradores pueden eliminar clientes.' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.clientes WHERE id = p_cliente FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El cliente ya no existe.' USING ERRCODE = 'P0002'; END IF;
  SELECT array_agg(DISTINCT numero_contrato), array_agg(id) INTO _nums, _ids FROM public.alquileres WHERE cliente_id = p_cliente;
  IF EXISTS (SELECT 1 FROM public.alquileres WHERE cliente_id = p_cliente AND estado IN ('reservado','activo','vencido','observado')) THEN _bloqueos := array_append(_bloqueos, 'alquileres_en_curso'); END IF;
  IF EXISTS (SELECT 1 FROM public.promocion_usos WHERE cliente_id = p_cliente OR numero_contrato = ANY(coalesce(_nums,'{}'))) THEN _bloqueos := array_append(_bloqueos, 'beneficios_comerciales'); END IF;
  IF EXISTS (SELECT 1 FROM public.cliente_cumpleanos WHERE cliente_id = p_cliente) THEN _bloqueos := array_append(_bloqueos, 'cumpleanos'); END IF;
  IF EXISTS (SELECT 1 FROM public.cumpleanos_solicitudes WHERE cliente_id = p_cliente) THEN _bloqueos := array_append(_bloqueos, 'solicitudes_cumpleanos'); END IF;
  IF EXISTS (SELECT 1 FROM public.cliente_clasificacion_marcas WHERE cliente_id = p_cliente) THEN _bloqueos := array_append(_bloqueos, 'marcas_clasificacion'); END IF;
  IF EXISTS (SELECT 1 FROM public.kommo_envios WHERE (cliente_id = p_cliente OR numero_contrato = ANY(coalesce(_nums,'{}'))) AND estado IN ('pendiente','procesando')) THEN _bloqueos := array_append(_bloqueos, 'kommo_en_curso'); END IF;
  IF EXISTS (SELECT 1 FROM public.kommo_devolucion_outbox WHERE numero_contrato = ANY(coalesce(_nums,'{}')) AND estado IN ('pendiente','procesando','verificacion_pendiente')) THEN _bloqueos := array_append(_bloqueos, 'kommo_devolucion_en_curso'); END IF;
  IF cardinality(_bloqueos) > 0 THEN
    RETURN jsonb_build_object('success', false, 'bloqueos', to_jsonb(_bloqueos));
  END IF;
  _r := jsonb_build_object('success', true, 'alquileres', coalesce(cardinality(_ids),0), 'contratos', coalesce(cardinality(_nums),0),
    'pagos', (SELECT count(*) FROM public.alquiler_pagos WHERE numero_contrato = ANY(coalesce(_nums,'{}'))),
    'envios', (SELECT count(*) FROM public.kommo_envios WHERE numero_contrato = ANY(coalesce(_nums,'{}'))));
  DELETE FROM public.alquiler_pagos WHERE numero_contrato = ANY(coalesce(_nums,'{}'));
  DELETE FROM public.kommo_envios WHERE numero_contrato = ANY(coalesce(_nums,'{}'));
  DELETE FROM public.contrato_correcciones WHERE numero_contrato = ANY(coalesce(_nums,'{}'));
  UPDATE public.traslados SET alquiler_id = NULL WHERE alquiler_id = ANY(coalesce(_ids,'{}'));
  DELETE FROM public.alquileres WHERE cliente_id = p_cliente;
  DELETE FROM public.contratos WHERE cliente_id = p_cliente;
  UPDATE public.kommo_prereservas SET cliente_id = NULL WHERE cliente_id = p_cliente;
  DELETE FROM public.clientes WHERE id = p_cliente;
  RETURN _r;  -- cualquier error en un paso revierte todos los anteriores
END $$;
REVOKE ALL ON FUNCTION public.eliminar_cliente_definitivo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.eliminar_cliente_definitivo(uuid) TO authenticated;
