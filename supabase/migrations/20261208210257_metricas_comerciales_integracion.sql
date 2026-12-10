-- Provisional metrics, no segmentation decisions or materialized customer data.
CREATE FUNCTION public.metricas_comerciales_2a(p_cliente uuid, p_fecha date)
RETURNS TABLE(contratos_validos bigint, primera_operacion date, ultima_operacion date,
 dias_desde_ultima integer, frecuencia_anual numeric, importe_contractual text,
 importe_pagado text, contratos_con_importe_incierto bigint)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
   RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501';
 END IF;
 IF p_cliente IS NULL OR p_fecha IS NULL THEN RAISE EXCEPTION 'Parámetros requeridos'; END IF;
 RETURN QUERY WITH por_contrato AS (
   SELECT c.numero_contrato, (c.created_at AT TIME ZONE 'America/Lima')::date AS fecha,
     CASE WHEN count(DISTINCT a.total)=1 AND count(a.total)=count(*) THEN min(a.total) ELSE NULL END AS total
   FROM public.contratos c JOIN public.alquileres a ON a.numero_contrato=c.numero_contrato
   WHERE c.cliente_id=p_cliente AND (c.created_at AT TIME ZONE 'America/Lima')::date <= p_fecha
   GROUP BY c.numero_contrato,c.created_at,c.cliente_id
   HAVING bool_and(a.cliente_id=c.cliente_id AND a.estado <> 'anulado')
 ), pagos AS (
   SELECT p.numero_contrato, sum(p.monto) AS pagado FROM public.alquiler_pagos p
   JOIN por_contrato c ON c.numero_contrato=p.numero_contrato
   WHERE p.anulado_at IS NULL AND (p.created_at AT TIME ZONE 'America/Lima')::date <= p_fecha
   GROUP BY p.numero_contrato
 ), agg AS (
   SELECT count(*)::bigint AS n, min(c.fecha) AS primera, max(c.fecha) AS ultima,
     count(*) FILTER (WHERE c.total IS NULL)::bigint AS inciertos,
     sum(c.total) AS total, sum(coalesce(p.pagado,0)) AS pagado
   FROM por_contrato c LEFT JOIN pagos p USING(numero_contrato)
 ) SELECT n,primera,ultima,CASE WHEN ultima IS NULL THEN NULL ELSE p_fecha-ultima END,
   CASE WHEN primera IS NULL THEN 0::numeric ELSE round(n::numeric*365.25/greatest(1,p_fecha-primera+1),2) END,
   CASE WHEN inciertos>0 THEN NULL ELSE coalesce(total,0)::text END,coalesce(pagado,0)::text,inciertos FROM agg;
END $$;
REVOKE ALL ON FUNCTION public.metricas_comerciales_2a(uuid,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.metricas_comerciales_2a(uuid,date) TO authenticated;
