\set ON_ERROR_STOP 1
-- Elegibilidad del asistente = reglas del registro transaccional.
INSERT INTO public.clientes VALUES ('c0000000-0000-0000-0000-0000000000f1','OCASIONAL'),('c0000000-0000-0000-0000-0000000000f2','VIP'),
 ('c0000000-0000-0000-0000-0000000000f3','EXCLUIDO'),('c0000000-0000-0000-0000-0000000000f4','REVISION'),('c0000000-0000-0000-0000-0000000000f5','OCASIONAL SIN CUMPLE');
INSERT INTO public.categorias_test VALUES ('c0000000-0000-0000-0000-0000000000f1','ocasional'),('c0000000-0000-0000-0000-0000000000f2','vip'),
 ('c0000000-0000-0000-0000-0000000000f3','excluido'),('c0000000-0000-0000-0000-0000000000f4','pendiente_revision'),('c0000000-0000-0000-0000-0000000000f5','ocasional');
INSERT INTO public.cliente_cumpleanos SELECT id, 10, extract(month FROM (now() AT TIME ZONE 'America/Lima'))::smallint FROM public.clientes WHERE id::text LIKE 'c0000000-0000-0000-0000-0000000000f%' AND id <> 'c0000000-0000-0000-0000-0000000000f5';
INSERT INTO public.promociones (id, nombre, tipo, descuento_tipo, descuento_valor, activo, segmentos) VALUES
 ('b0000000-0000-0000-0000-0000000000f1','CUMPLE SEG','cumpleanos','porcentaje',10,true, ARRAY['vip','frecuente','regular','nuevo','ocasional','inactivo','sin_operaciones']),
 ('b0000000-0000-0000-0000-0000000000f2','CUMPLE LIBRE','cumpleanos','porcentaje',10,true, ARRAY[]::text[]),
 ('b0000000-0000-0000-0000-0000000000f3','CUMPLE SOLO VIP','cumpleanos','porcentaje',10,true, ARRAY['vip']);
CREATE FUNCTION public.t_eleg(c text, p text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN e.elegible THEN 'OK:'||e.descuento||':'||e.total ELSE e.motivo END FROM public.elegibilidad_promociones_cliente(c::uuid, 70) e WHERE e.promocion_id = p::uuid $$;
SET test.uid = '00000000-0000-0000-0000-0000000000a2';
SELECT public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f1','b0000000-0000-0000-0000-0000000000f1') = 'OK:7.00:63.00', 'ocasional + cumpleaños con segmentos: elegible, S/ 7 sobre S/ 70');
SELECT public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f1','b0000000-0000-0000-0000-0000000000f2') = 'OK:7.00:63.00', 'ocasional + cumpleaños sin segmentos: elegible');
SELECT public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f1','b0000000-0000-0000-0000-0000000000f3') = 'segmento_no_elegible', 'ocasional + solo VIP: segmento no elegible');
SELECT public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f2','b0000000-0000-0000-0000-0000000000f3') = 'OK:7.00:63.00', 'VIP + solo VIP: elegible');
SELECT public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f2','b0000000-0000-0000-0000-0000000000f2') = 'OK:7.00:63.00', 'VIP + sin segmentos: elegible');
SELECT public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f3','b0000000-0000-0000-0000-0000000000f1') = 'clasificacion_no_elegible', 'excluido + con segmentos: no elegible');
SELECT public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f3','b0000000-0000-0000-0000-0000000000f2') = 'clasificacion_no_elegible', 'excluido + sin segmentos: no elegible');
SELECT public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f4','b0000000-0000-0000-0000-0000000000f1') = 'clasificacion_no_elegible', 'pendiente de revisión + con segmentos: no elegible');
SELECT public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f4','b0000000-0000-0000-0000-0000000000f2') = 'clasificacion_no_elegible', 'pendiente de revisión + sin segmentos: no elegible');
SELECT public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f5','b0000000-0000-0000-0000-0000000000f2') = 'sin_cumpleanos_confirmado', 'sin cumpleaños: motivo explícito');
SELECT public.t_ok(NOT EXISTS (SELECT 1 FROM information_schema.routines r JOIN information_schema.parameters p USING (specific_name) WHERE r.routine_name='elegibilidad_promociones_cliente' AND p.parameter_name='categoria'), 'la respuesta no incluye la categoría');
SELECT public.t_ok(NOT EXISTS (SELECT 1 FROM public.promocion_usos WHERE cliente_id::text LIKE 'c0000000-0000-0000-0000-0000000000f%'), 'consulta sin efectos: ningún uso registrado');
-- Paridad: lo que el asistente declara elegible, el registro transaccional lo acepta con los mismos importes.
DO $$ DECLARE r jsonb; e record; BEGIN
 SELECT * INTO e FROM public.elegibilidad_promociones_cliente('c0000000-0000-0000-0000-0000000000f1', 70) WHERE promocion_id='b0000000-0000-0000-0000-0000000000f1';
 r := public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-0000000000f0', 70, 'c0000000-0000-0000-0000-0000000000f1'),
   jsonb_build_object('id', e.promocion_id, 'version', e.version, 'importe_original', e.importe_original, 'descuento', e.descuento));
 PERFORM public.t_ok((r->>'total')::numeric = e.total, 'paridad asistente ↔ registro transaccional (total 63.00)');
 PERFORM public.t_ok(public.t_eleg('c0000000-0000-0000-0000-0000000000f1','b0000000-0000-0000-0000-0000000000f1') = 'limite_utilizado', 'tras usarlo: beneficio ya utilizado');
 PERFORM public.t_ok(public.t_err($q$SELECT public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-0000000000f1', 70, 'c0000000-0000-0000-0000-0000000000f3'), public.t_promo(70, 'b0000000-0000-0000-0000-0000000000f2'))$q$) LIKE 'PROMOCION_NO_ELEGIBLE%clasificacion_no_elegible%', 'paridad: excluido rechazado también en el registro');
END $$;
SET test.uid = '00000000-0000-0000-0000-0000000000ff';
SELECT public.t_ok(public.t_err($q$SELECT * FROM public.elegibilidad_promociones_cliente('c0000000-0000-0000-0000-0000000000f1', 70)$q$) LIKE 'No autorizado%', 'sin personal activo: rechazado');
