\set ON_ERROR_STOP 1
SET test.uid = '00000000-0000-0000-0000-0000000000a2';
DO $$ DECLARE r jsonb; n text; C3 uuid := 'c0000000-0000-0000-0000-000000000003'; BEGIN
 -- Multidisfraz con descuento fijo y métricas netas (definición real de contrato válido).
 r := public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000020', 300, C3, 0, 'd0000000-0000-0000-0000-000000000021') || '{"items":[{"disfraz_id":"d0000000-0000-0000-0000-000000000020"},{"disfraz_id":"d0000000-0000-0000-0000-000000000021"},{"disfraz_id":"d0000000-0000-0000-0000-000000000022"}]}', public.t_promo(300, 'b0000000-0000-0000-0000-000000000002'));
 n := r->>'numero_contrato';
 PERFORM public.t_ok((SELECT total FROM public._contratos_validos_comerciales((now() AT TIME ZONE 'America/Lima')::date) WHERE numero_contrato=n) = 275, 'métricas: 3 disfraces cuentan el neto una sola vez (300 − 25 = 275)');
 -- Pagos posteriores, anulación y saldo sobre el neto.
 INSERT INTO public.alquiler_pagos (numero_contrato, monto) VALUES (n, 100), (n, 50);
 UPDATE public.alquiler_pagos SET anulado_at = now() WHERE numero_contrato=n AND monto=50;
 PERFORM public.t_ok((SELECT min(a.total) - (SELECT sum(monto) FROM public.alquiler_pagos p WHERE p.numero_contrato=n AND anulado_at IS NULL) FROM public.alquileres a WHERE a.numero_contrato=n) = 175, 'pago parcial + anulación: saldo 175 sobre el neto');
 -- Correcciones: identidad sí; importe, cliente o composición no.
 UPDATE public.contratos SET cliente_nombre_snapshot = 'NOMBRE CORREGIDO' WHERE numero_contrato=n;
 UPDATE public.alquileres SET estado='devuelto', garantia=50 WHERE numero_contrato=n AND disfraz_id='d0000000-0000-0000-0000-000000000022';
 PERFORM public.t_ok(true, 'corrección de identidad, estado y garantía permitidas');
 PERFORM public.t_ok(public.t_err(format('UPDATE public.alquileres SET total=300 WHERE numero_contrato=%L', n)) LIKE 'CONTRATO_CON_BENEFICIO%', 'cambio de importe bloqueado');
 PERFORM public.t_ok(public.t_err(format('UPDATE public.alquileres SET cliente_id=%L WHERE numero_contrato=%L', 'c0000000-0000-0000-0000-000000000001', n)) LIKE 'CONTRATO_CON_BENEFICIO%', 'cambio de cliente bloqueado');
 PERFORM public.t_ok(public.t_err(format('UPDATE public.contratos SET cliente_id=%L WHERE numero_contrato=%L', 'c0000000-0000-0000-0000-000000000001', n)) LIKE 'CONTRATO_CON_BENEFICIO%', 'cambio de titular bloqueado');
 PERFORM public.t_ok(public.t_err(format('INSERT INTO public.alquileres (numero_contrato, disfraz_id, cliente_id, user_id) VALUES (%L, %L, %L, %L)', n, 'd0000000-0000-0000-0000-000000000023', C3, '00000000-0000-0000-0000-0000000000a2')) LIKE 'CONTRATO_CON_BENEFICIO%', 'añadir disfraz bloqueado');
 PERFORM public.t_ok((SELECT condiciones->>'descuento_valor' FROM public.promocion_usos WHERE numero_contrato=n) = '25.00', 'condiciones históricas conservadas');
 -- Contratos sin promoción siguen editables como antes.
 r := public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000024', 90, C3), NULL);
 UPDATE public.alquileres SET total=95 WHERE numero_contrato=r->>'numero_contrato';
 PERFORM public.t_ok(true, 'contrato sin promoción: sin regresión en ediciones');
END $$;

-- Borrado transaccional.
SET test.uid = '00000000-0000-0000-0000-0000000000a2';
SELECT public.t_ok(public.t_err($q$SELECT public.eliminar_cliente_definitivo('c0000000-0000-0000-0000-0000000000e1')$q$) LIKE 'Solo administradores%', 'borrado: operador no autorizado');
SET test.uid = '00000000-0000-0000-0000-0000000000a1';
INSERT INTO public.cliente_clasificacion_marcas (cliente_id) VALUES ('c0000000-0000-0000-0000-0000000000e2');
DO $$ DECLARE r jsonb; BEGIN
 PERFORM public.t_ok(public.eliminar_cliente_definitivo('c0000000-0000-0000-0000-000000000001')->'bloqueos' ? 'beneficios_comerciales', 'borrado rechazado por beneficios, sin borrar nada');
 PERFORM public.t_ok(EXISTS(SELECT 1 FROM public.alquiler_pagos p JOIN public.alquileres a USING (numero_contrato) WHERE a.cliente_id='c0000000-0000-0000-0000-000000000001'), 'pagos del cliente intactos tras el rechazo');
 PERFORM public.t_ok(public.eliminar_cliente_definitivo('c0000000-0000-0000-0000-000000000002')->'bloqueos' ? 'cumpleanos', 'cliente con cumpleaños: rechazado (sin cambiar retención)');
 PERFORM public.t_ok(public.eliminar_cliente_definitivo('c0000000-0000-0000-0000-0000000000e2')->'bloqueos' ? 'marcas_clasificacion', 'cliente con marcas: rechazado');
 -- Cliente borrable con contrato devuelto y Kommo en curso → rechazado; tras terminar Kommo → borrado completo.
 r := public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000030', 60, 'c0000000-0000-0000-0000-0000000000e1', 60), NULL);
 UPDATE public.alquileres SET estado='devuelto' WHERE numero_contrato=r->>'numero_contrato';
 INSERT INTO public.kommo_envios (numero_contrato, estado) VALUES (r->>'numero_contrato', 'procesando');
 PERFORM public.t_ok(public.eliminar_cliente_definitivo('c0000000-0000-0000-0000-0000000000e1')->'bloqueos' ? 'kommo_en_curso', 'Kommo en curso bloquea el borrado');
 UPDATE public.kommo_envios SET estado='enviado_kommo' WHERE numero_contrato=r->>'numero_contrato';
 PERFORM public.t_ok((public.eliminar_cliente_definitivo('c0000000-0000-0000-0000-0000000000e1')->>'success')::boolean, 'borrado ejecutado');
 PERFORM public.t_ok(true
   AND NOT EXISTS(SELECT 1 FROM public.clientes WHERE id='c0000000-0000-0000-0000-0000000000e1')
   AND NOT EXISTS(SELECT 1 FROM public.alquiler_pagos WHERE numero_contrato=r->>'numero_contrato')
   AND NOT EXISTS(SELECT 1 FROM public.contratos WHERE numero_contrato=r->>'numero_contrato'), 'borrado completo de cliente sin historial comercial');
END $$;
-- Fallo a mitad del borrado → nada borrado.
DO $$ DECLARE r jsonb; BEGIN
 INSERT INTO public.clientes VALUES ('c0000000-0000-0000-0000-0000000000e3','CLIENTE FALLO');
 r := public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000031', 60, 'c0000000-0000-0000-0000-0000000000e3', 30), NULL);
 UPDATE public.alquileres SET estado='devuelto' WHERE numero_contrato=r->>'numero_contrato';
 CREATE TABLE public.t_bloqueo (contrato text REFERENCES public.contratos(numero_contrato));
 INSERT INTO public.t_bloqueo VALUES (r->>'numero_contrato');
 PERFORM public.t_ok(public.t_err($q$SELECT public.eliminar_cliente_definitivo('c0000000-0000-0000-0000-0000000000e3')$q$) LIKE '%foreign key%', 'fallo en el último paso del borrado');
 PERFORM public.t_ok(EXISTS(SELECT 1 FROM public.alquiler_pagos WHERE numero_contrato=r->>'numero_contrato') AND EXISTS(SELECT 1 FROM public.alquileres WHERE numero_contrato=r->>'numero_contrato'), 'rollback del borrado: pagos y alquileres intactos');
END $$;
-- Ninguna vía directa registra descuento sin consumir beneficio.
DO $$ DECLARE r jsonb; BEGIN
 INSERT INTO public.clientes VALUES ('c0000000-0000-0000-0000-0000000000e4','CLIENTE DIRECTO');
 PERFORM public.t_ok(public.t_err($q$INSERT INTO public.alquileres (numero_contrato, disfraz_id, cliente_id, user_id, total, importe_original, descuento) VALUES ('900001','d0000000-0000-0000-0000-000000000032','c0000000-0000-0000-0000-0000000000e4','00000000-0000-0000-0000-0000000000a2',80,100,20)$q$) LIKE 'DESCUENTO_SIN_BENEFICIO%', 'insertar descuento directo bloqueado');
 r := public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000033', 60, 'c0000000-0000-0000-0000-0000000000e4', 0), NULL);
 PERFORM public.t_ok(public.t_err(format('UPDATE public.alquileres SET descuento=10, importe_original=70 WHERE numero_contrato=%L', r->>'numero_contrato')) LIKE 'DESCUENTO_SIN_BENEFICIO%', 'añadir descuento a contrato sin beneficio bloqueado');
END $$;
