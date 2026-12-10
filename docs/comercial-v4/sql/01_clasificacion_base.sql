-- Comercial V4 etapa 2 — parte 1 (solo remoto, NO aplicado).
-- Extrae el cuerpo de clasificacion_comercial_clientes (0017) a una función interna sin
-- comprobación de rol, para que la RPC de contrato pueda revalidar la categoría de cualquier
-- operador. El comportamiento público no cambia. ANTES DE APLICAR: comparar con
-- pg_get_functiondef de la versión remota.
CREATE FUNCTION public._clasificacion_comercial_base(p_fecha date, p_ids uuid[] DEFAULT NULL)
RETURNS TABLE(cliente_id uuid, categoria text, contratos_total integer, contratos_12m integer,
  ultima_operacion date, motivos_revision text[], alertas text[], volumen_confirmado boolean)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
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

REVOKE ALL ON FUNCTION public._clasificacion_comercial_base(date, uuid[]) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.clasificacion_comercial_clientes(p_fecha date, p_ids uuid[] DEFAULT NULL)
RETURNS TABLE(cliente_id uuid, categoria text, contratos_total integer, contratos_12m integer,
  ultima_operacion date, motivos_revision text[], alertas text[], volumen_confirmado boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
   RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501';
 END IF;
 IF p_fecha IS NULL THEN RAISE EXCEPTION 'Parámetros requeridos'; END IF;
 RETURN QUERY SELECT * FROM public._clasificacion_comercial_base(p_fecha, p_ids);
END $$;
