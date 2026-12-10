-- Copia literal de 0017 (definición de contrato válido usada por las métricas).
CREATE FUNCTION public._contratos_validos_comerciales(p_fecha date)
RETURNS TABLE(numero_contrato text, cliente_id uuid, fecha date, total numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
  SELECT c.numero_contrato, c.cliente_id, (c.created_at AT TIME ZONE 'America/Lima')::date,
    CASE WHEN count(DISTINCT a.total)=1 AND count(a.total)=count(*) THEN min(a.total) ELSE NULL END
  FROM public.contratos c JOIN public.alquileres a ON a.numero_contrato=c.numero_contrato
  WHERE (c.created_at AT TIME ZONE 'America/Lima')::date <= p_fecha
  GROUP BY c.numero_contrato, c.created_at, c.cliente_id
  HAVING bool_and(a.cliente_id=c.cliente_id AND a.estado <> 'anulado')
$$;
