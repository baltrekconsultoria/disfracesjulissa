-- All decisions and deletions happen in one database transaction. No HTTP.
CREATE FUNCTION public.admin_gestionar_cliente(p_cliente uuid, p_modo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_numeros text[]; v_activos integer; v_contratos integer; v_alquileres integer; v_pagos integer; v_envios integer; v_activos_lista jsonb; v_legacy_consent boolean := false;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN
   RAISE EXCEPTION 'Solo administradores pueden eliminar clientes' USING ERRCODE='42501';
 END IF;
 IF p_cliente IS NULL OR p_modo NOT IN ('hard','archive') OR p_modo IS NULL THEN
   RAISE EXCEPTION 'Parámetros inválidos' USING ERRCODE='22023';
 END IF;
 -- FK inserts against cliente_id wait on this row lock, including consent.
 PERFORM 1 FROM public.clientes WHERE id=p_cliente FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','El cliente ya no existe.','code','not_found'); END IF;
 IF p_modo='archive' THEN
   UPDATE public.clientes SET activo=false WHERE id=p_cliente;
   RETURN jsonb_build_object('success',true,'modo','archive');
 END IF;
 IF to_regclass('public.cliente_consentimiento_comercial') IS NOT NULL THEN
   EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.cliente_consentimiento_comercial WHERE cliente_id=$1)' INTO v_legacy_consent USING p_cliente;
 END IF;
 IF v_legacy_consent THEN
   RETURN jsonb_build_object('error','No se puede eliminar: existe historial de consentimiento.','code','consent_restricted');
 END IF;
 -- Lock existing contract/rental rows and reject inconsistent shared ownership.
 PERFORM 1 FROM public.contratos WHERE cliente_id=p_cliente ORDER BY numero_contrato FOR UPDATE;
 PERFORM 1 FROM public.alquileres WHERE cliente_id=p_cliente ORDER BY id FOR UPDATE;
 -- numero_contrato is text without an FK in kommo_envios: row locks alone do
 -- not prevent a conflicting insert after the ownership check.
 LOCK TABLE public.kommo_envios IN SHARE ROW EXCLUSIVE MODE;
 SELECT coalesce(array_agg(numero_contrato ORDER BY numero_contrato),ARRAY[]::text[]),count(*) INTO v_numeros,v_contratos
 FROM public.contratos WHERE cliente_id=p_cliente;
 IF EXISTS (SELECT 1 FROM public.alquileres WHERE (numero_contrato=ANY(v_numeros) AND cliente_id<>p_cliente)
    OR (cliente_id=p_cliente AND NOT (numero_contrato=ANY(v_numeros))))
    OR EXISTS (SELECT 1 FROM public.kommo_envios e LEFT JOIN public.alquileres a ON a.id=e.alquiler_id
      WHERE e.numero_contrato=ANY(v_numeros) AND ((e.cliente_id IS NOT NULL AND e.cliente_id<>p_cliente) OR (a.cliente_id IS NOT NULL AND a.cliente_id<>p_cliente))) THEN
   RETURN jsonb_build_object('error','Contrato compartido o identidad inconsistente: revisión manual.','code','shared_contract');
 END IF;
 SELECT count(*) INTO v_activos FROM public.alquileres WHERE cliente_id=p_cliente AND estado IN ('reservado','activo','vencido','observado');
 IF v_activos>0 THEN
   SELECT coalesce(jsonb_agg(DISTINCT numero_contrato),'[]'::jsonb) INTO v_activos_lista FROM public.alquileres WHERE cliente_id=p_cliente AND estado IN ('reservado','activo','vencido','observado');
   RETURN jsonb_build_object('error',format('No se puede eliminar: el cliente tiene %s alquiler(es) en curso.',v_activos),'code','active_rentals','en_curso',v_activos,'contratos',v_activos_lista);
 END IF;
 -- Preserve immutable physical inspections and durable outbox, which have RESTRICT FKs.
 IF EXISTS (SELECT 1 FROM public.devolucion_inspecciones i JOIN public.alquileres a ON a.id=i.alquiler_id WHERE a.cliente_id=p_cliente)
    OR EXISTS (SELECT 1 FROM public.kommo_devolucion_outbox WHERE numero_contrato=ANY(v_numeros)) THEN
   RETURN jsonb_build_object('error','Existe historial de devolución protegido.','code','return_history');
 END IF;
 SELECT count(*) INTO v_alquileres FROM public.alquileres WHERE cliente_id=p_cliente;
 SELECT count(*) INTO v_pagos FROM public.alquiler_pagos WHERE numero_contrato=ANY(v_numeros);
 SELECT count(*) INTO v_envios FROM public.kommo_envios WHERE numero_contrato=ANY(v_numeros);
 DELETE FROM public.alquiler_pagos WHERE numero_contrato=ANY(v_numeros);
 DELETE FROM public.kommo_envios WHERE numero_contrato=ANY(v_numeros);
 DELETE FROM public.contrato_correcciones WHERE numero_contrato=ANY(v_numeros);
 UPDATE public.traslados SET alquiler_id=NULL WHERE alquiler_id IN (SELECT id FROM public.alquileres WHERE cliente_id=p_cliente);
 DELETE FROM public.alquileres WHERE cliente_id=p_cliente;
 DELETE FROM public.contratos WHERE cliente_id=p_cliente;
 UPDATE public.kommo_prereservas SET cliente_id=NULL WHERE cliente_id=p_cliente;
 DELETE FROM public.clientes WHERE id=p_cliente;
 RETURN jsonb_build_object('success',true,'modo','hard','resumen',jsonb_build_object('alquileres',v_alquileres,'contratos',v_contratos,'pagos',v_pagos,'envios',v_envios));
END $$;
REVOKE ALL ON FUNCTION public.admin_gestionar_cliente(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_gestionar_cliente(uuid,text) TO authenticated;
