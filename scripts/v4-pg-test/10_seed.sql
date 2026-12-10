INSERT INTO public.staff VALUES ('00000000-0000-0000-0000-0000000000a1', true), ('00000000-0000-0000-0000-0000000000a2', false);
INSERT INTO public.clientes VALUES ('c0000000-0000-0000-0000-000000000001','CLIENTE SINTETICO'), ('c0000000-0000-0000-0000-0000000000c9','CLIENTE CONCURRENCIA'),
  ('c0000000-0000-0000-0000-000000000002','CLIENTE EXCLUIDO'), ('c0000000-0000-0000-0000-000000000003','CLIENTE SIN CUMPLE'), ('c0000000-0000-0000-0000-0000000000d1','CLIENTE CARRERA'), ('c0000000-0000-0000-0000-0000000000e1','CLIENTE BORRABLE'), ('c0000000-0000-0000-0000-0000000000e2','CLIENTE CON MARCA');
INSERT INTO public.categorias_test VALUES ('c0000000-0000-0000-0000-000000000002','excluido');
INSERT INTO public.cliente_cumpleanos SELECT id, 15, extract(month FROM (now() AT TIME ZONE 'America/Lima'))::smallint FROM public.clientes WHERE id NOT IN ('c0000000-0000-0000-0000-000000000003','c0000000-0000-0000-0000-0000000000e1','c0000000-0000-0000-0000-0000000000d1');
INSERT INTO public.disfraces SELECT ('d0000000-0000-0000-0000-0000000000' || lpad(to_hex(g),2,'0'))::uuid, 'DJ-'||g FROM generate_series(1,250) g;
INSERT INTO public.promociones (id, nombre, tipo, descuento_tipo, descuento_valor, activo) VALUES
  ('b0000000-0000-0000-0000-000000000001','CUMPLE 10','cumpleanos','porcentaje',10,true),
  ('b0000000-0000-0000-0000-000000000002','FIJO 30','general','monto',30,true),
  ('b0000000-0000-0000-0000-000000000003','INACTIVA','general','monto',5,false),
  ('b0000000-0000-0000-0000-000000000004','GENERAL 10%','general','porcentaje',10,true);
CREATE FUNCTION public.t_payload(d uuid, total numeric, c uuid DEFAULT 'c0000000-0000-0000-0000-0000000000c9', acuenta numeric DEFAULT 0, extra uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('cliente_id', c, 'total', total, 'a_cuenta', acuenta, 'garantia', 100, 'garantia_tipo', 'efectivo', 'medio_pago', 'YAPE',
    'items', jsonb_build_array(jsonb_build_object('disfraz_id', d)) || CASE WHEN extra IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('disfraz_id', extra)) END) $$;
CREATE FUNCTION public.t_promo(importe numeric, pid uuid DEFAULT 'b0000000-0000-0000-0000-000000000001') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('id', p.id, 'version', p.version, 'importe_original', importe,
    'descuento', least(importe, round(CASE WHEN p.descuento_tipo='porcentaje' THEN importe*p.descuento_valor/100 ELSE p.descuento_valor END, 2)))
  FROM public.promociones p WHERE p.id = pid $$;
CREATE FUNCTION public.t_err(sql text) RETURNS text LANGUAGE plpgsql AS $$ DECLARE m text; d text; BEGIN EXECUTE sql; RETURN 'SIN_ERROR';
 EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS m = MESSAGE_TEXT, d = PG_EXCEPTION_DETAIL; RETURN m || CASE WHEN coalesce(d,'')<>'' THEN ' / '||d ELSE '' END; END $$;
CREATE FUNCTION public.t_ok(cond boolean, nombre text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
 IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FALLO: %', nombre; END IF; RAISE NOTICE 'OK  %', nombre; END $$;
