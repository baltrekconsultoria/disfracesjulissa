-- Authenticated clients can only mutate through the compare-and-set RPC.
REVOKE INSERT ON public.cliente_cumpleanos FROM authenticated;
REVOKE UPDATE (dia,mes,actualizado_por) ON public.cliente_cumpleanos FROM authenticated;
CREATE FUNCTION public.guardar_cumpleanos_revision(p_cliente uuid,p_dia integer,p_mes integer,p_revision integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE nueva integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
 IF p_cliente IS NULL OR p_dia IS NULL OR p_mes IS NULL OR (p_revision IS NOT NULL AND p_revision<1) THEN RAISE EXCEPTION 'Datos inválidos' USING ERRCODE='22023'; END IF;
 IF p_revision IS NULL THEN
   INSERT INTO public.cliente_cumpleanos(cliente_id,dia,mes,actualizado_por) VALUES(p_cliente,p_dia,p_mes,auth.uid())
   ON CONFLICT(cliente_id) DO NOTHING RETURNING revision INTO nueva;
 ELSE
   UPDATE public.cliente_cumpleanos SET dia=p_dia,mes=p_mes,actualizado_por=auth.uid()
   WHERE cliente_id=p_cliente AND revision=p_revision RETURNING revision INTO nueva;
 END IF;
 IF nueva IS NULL THEN RETURN jsonb_build_object('ok',false,'code','conflict'); END IF;
 RETURN jsonb_build_object('ok',true,'revision',nueva);
END $$;
REVOKE ALL ON FUNCTION public.guardar_cumpleanos_revision(uuid,integer,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.guardar_cumpleanos_revision(uuid,integer,integer,integer) TO authenticated;
