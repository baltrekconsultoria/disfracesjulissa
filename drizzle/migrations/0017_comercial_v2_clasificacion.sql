CREATE TABLE public.cliente_clasificacion_marcas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES public.clientes(id),
  accion text NOT NULL CHECK (accion IN ('excluir','revertir_exclusion','confirmar_volumen','revertir_volumen')),
  motivo text NOT NULL CHECK (length(btrim(motivo)) >= 5),
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cliente_clasificacion_marcas_cliente_idx ON public.cliente_clasificacion_marcas (cliente_id, created_at DESC);
ALTER TABLE public.cliente_clasificacion_marcas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins ven marcas de clasificacion" ON public.cliente_clasificacion_marcas
  FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
REVOKE INSERT, UPDATE, DELETE ON public.cliente_clasificacion_marcas FROM anon, authenticated;

-- Definición única de contrato válido (Comercial V1): no anulado, todas las líneas del mismo cliente, fecha Lima.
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
REVOKE ALL ON FUNCTION public._contratos_validos_comerciales(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._contratos_validos_comerciales(date) TO authenticated;

CREATE OR REPLACE FUNCTION public.metricas_comerciales_2a(p_cliente uuid, p_fecha date)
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
   SELECT v.numero_contrato, v.fecha, v.total FROM public._contratos_validos_comerciales(p_fecha) v WHERE v.cliente_id=p_cliente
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

-- Reglas en orden de precedencia (función pura, probada por límites).
CREATE FUNCTION public._categoria_comercial(p_activo boolean, p_excluido boolean, p_pendiente boolean,
  p_total integer, p_12m integer, p_ultima date, p_fecha date)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN NOT p_activo THEN 'archivado'
    WHEN p_excluido THEN 'excluido'
    WHEN p_pendiente THEN 'pendiente_revision'
    WHEN p_total = 0 THEN 'sin_operaciones'
    WHEN p_12m = 0 THEN 'inactivo'
    WHEN p_12m >= 5 THEN 'vip'
    WHEN p_12m >= 3 THEN 'frecuente'
    WHEN p_12m = 2 THEN 'regular'
    WHEN p_total = 1 AND p_ultima >= p_fecha - 90 THEN 'nuevo'
    ELSE 'ocasional' END
$$;

CREATE FUNCTION public.clasificacion_comercial_clientes(p_fecha date, p_ids uuid[] DEFAULT NULL)
RETURNS TABLE(cliente_id uuid, categoria text, contratos_total integer, contratos_12m integer,
  ultima_operacion date, motivos_revision text[], alertas text[], volumen_confirmado boolean)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
   RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501';
 END IF;
 IF p_fecha IS NULL THEN RAISE EXCEPTION 'Parámetros requeridos'; END IF;
 RETURN QUERY WITH v AS (SELECT * FROM public._contratos_validos_comerciales(p_fecha)),
 ident AS (
   SELECT DISTINCT c.cliente_id FROM public.contratos c JOIN public.alquileres a ON a.numero_contrato=c.numero_contrato
   WHERE a.estado <> 'anulado' AND a.cliente_id <> c.cliente_id
 ),
 docs AS (SELECT k.dni FROM public.clientes k WHERE k.activo AND coalesce(btrim(k.dni),'')<>'' GROUP BY k.dni HAVING count(*)>1),
 tels AS (SELECT k.telefono FROM public.clientes k WHERE k.activo AND coalesce(btrim(k.telefono),'')<>'' GROUP BY k.telefono HAVING count(*)>1),
 marcas AS (
   SELECT m.cliente_id,
     (array_agg(m.accion ORDER BY m.created_at DESC) FILTER (WHERE m.accion IN ('excluir','revertir_exclusion')))[1]='excluir' AS excl,
     (array_agg(m.accion ORDER BY m.created_at DESC) FILTER (WHERE m.accion IN ('confirmar_volumen','revertir_volumen')))[1]='confirmar_volumen' AS vol
   FROM public.cliente_clasificacion_marcas m GROUP BY m.cliente_id
 ),
 base AS (
   SELECT k.id, k.activo,
     (SELECT count(*) FROM v WHERE v.cliente_id=k.id)::int AS n,
     (SELECT count(*) FROM v WHERE v.cliente_id=k.id AND v.fecha > p_fecha - interval '12 months')::int AS n12,
     (SELECT max(v.fecha) FROM v WHERE v.cliente_id=k.id) AS ult,
     EXISTS(SELECT 1 FROM v WHERE v.cliente_id=k.id AND v.total IS NULL) AS imp,
     k.activo AND EXISTS(SELECT 1 FROM docs d WHERE d.dni=k.dni) AS dupdoc,
     k.activo AND EXISTS(SELECT 1 FROM tels t WHERE t.telefono=k.telefono) AS duptel,
     coalesce(btrim(k.dni),'')='' OR coalesce(btrim(k.telefono),'')='' AS incompleto,
     EXISTS(SELECT 1 FROM ident i WHERE i.cliente_id=k.id) AS idinc,
     coalesce(mk.excl,false) AS excl, coalesce(mk.vol,false) AS vol
   FROM public.clientes k LEFT JOIN marcas mk ON mk.cliente_id=k.id
   WHERE p_ids IS NULL OR k.id = ANY(p_ids)
 ),
 r AS (
   SELECT b.*, array_remove(ARRAY[
       CASE WHEN b.dupdoc THEN 'documento_duplicado' END,
       CASE WHEN b.idinc THEN 'identidad_inconsistente' END,
       CASE WHEN b.n >= 50 AND NOT b.vol THEN 'volumen_atipico' END], NULL) AS mot
   FROM base b
 )
 SELECT r.id, public._categoria_comercial(r.activo, r.excl, cardinality(r.mot)>0, r.n, r.n12, r.ult, p_fecha),
   r.n, r.n12, r.ult, r.mot,
   array_remove(ARRAY[
     CASE WHEN r.dupdoc THEN 'documento_duplicado' END,
     CASE WHEN r.duptel THEN 'telefono_compartido' END,
     CASE WHEN r.incompleto THEN 'datos_incompletos' END,
     CASE WHEN r.imp THEN 'importe_inconsistente' END], NULL),
   r.vol
 FROM r;
END $$;
REVOKE ALL ON FUNCTION public.clasificacion_comercial_clientes(date, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clasificacion_comercial_clientes(date, uuid[]) TO authenticated;

CREATE FUNCTION public.marcar_clasificacion_cliente(p_cliente uuid, p_accion text, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _uid uuid := auth.uid(); _ult text; _grupo text[];
BEGIN
 IF _uid IS NULL OR NOT public.has_role(_uid, 'admin'::public.app_role) THEN
   RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501';
 END IF;
 IF p_accion NOT IN ('excluir','revertir_exclusion','confirmar_volumen','revertir_volumen') THEN RAISE EXCEPTION 'Acción inválida'; END IF;
 IF length(btrim(coalesce(p_motivo,''))) < 5 THEN RAISE EXCEPTION 'El motivo es obligatorio (mínimo 5 caracteres)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.clientes WHERE id=p_cliente) THEN RAISE EXCEPTION 'Cliente no encontrado'; END IF;
 _grupo := CASE WHEN p_accion IN ('excluir','revertir_exclusion') THEN ARRAY['excluir','revertir_exclusion'] ELSE ARRAY['confirmar_volumen','revertir_volumen'] END;
 PERFORM pg_advisory_xact_lock(hashtext('clasif:'||p_cliente::text));
 SELECT accion INTO _ult FROM public.cliente_clasificacion_marcas WHERE cliente_id=p_cliente AND accion=ANY(_grupo) ORDER BY created_at DESC LIMIT 1;
 IF p_accion IN ('excluir','confirmar_volumen') AND _ult = p_accion THEN RAISE EXCEPTION 'La marca ya está activa'; END IF;
 IF p_accion = 'revertir_exclusion' AND _ult IS DISTINCT FROM 'excluir' THEN RAISE EXCEPTION 'No hay exclusión activa'; END IF;
 IF p_accion = 'revertir_volumen' AND _ult IS DISTINCT FROM 'confirmar_volumen' THEN RAISE EXCEPTION 'No hay confirmación activa'; END IF;
 IF p_accion = 'confirmar_volumen' AND (SELECT count(*) FROM public._contratos_validos_comerciales((now() AT TIME ZONE 'America/Lima')::date) v WHERE v.cliente_id=p_cliente) < 50 THEN
   RAISE EXCEPTION 'El cliente no tiene volumen atípico';
 END IF;
 INSERT INTO public.cliente_clasificacion_marcas(cliente_id, accion, motivo, user_id) VALUES (p_cliente, p_accion, upper(btrim(p_motivo)), _uid);
 RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.marcar_clasificacion_cliente(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_clasificacion_cliente(uuid, text, text) TO authenticated;