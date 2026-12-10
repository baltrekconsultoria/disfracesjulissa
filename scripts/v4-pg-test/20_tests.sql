\set ON_ERROR_STOP 1
SET client_min_messages = notice;
SET test.uid = '00000000-0000-0000-0000-0000000000a2';
DO $$ DECLARE r jsonb; r2 jsonb; n int; C1 uuid := 'c0000000-0000-0000-0000-000000000001'; BEGIN
 -- Sin promoción: igual que antes (total intacto, sin columnas de descuento ni uso).
 r := public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000001', 150, C1, 50), NULL);
 PERFORM public.t_ok((SELECT total=150 AND importe_original IS NULL AND descuento IS NULL AND garantia=100 FROM public.alquileres WHERE numero_contrato=r->>'numero_contrato'), 'contrato sin promoción conserva total y garantía');
 PERFORM public.t_ok((SELECT sum(monto)=50 FROM public.alquiler_pagos WHERE numero_contrato=r->>'numero_contrato'), 'pago inicial registrado');
 PERFORM public.t_ok(NOT EXISTS(SELECT 1 FROM public.promocion_usos WHERE numero_contrato=r->>'numero_contrato'), 'sin uso de beneficio');

 -- Cumpleaños 10% multidisfraz, con redondeo y garantía independiente.
 r := public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000002', 133.33, C1, 20, 'd0000000-0000-0000-0000-000000000003'), public.t_promo(133.33));
 PERFORM public.t_ok((r->>'descuento')::numeric=13.33 AND (r->>'total')::numeric=120.00, 'cumpleaños 10% redondeado (133.33 → 120.00)');
 PERFORM public.t_ok((SELECT count(*)=2 AND bool_and(total=120 AND importe_original=133.33 AND descuento=13.33 AND garantia=100 AND promocion_uso_id IS NOT NULL) FROM public.alquileres WHERE numero_contrato=r->>'numero_contrato'), 'multidisfraz: mismo neto por contrato, garantía intacta');
 PERFORM public.t_ok((SELECT count(*)=1 FROM public.promocion_usos WHERE numero_contrato=r->>'numero_contrato'), 'un solo uso por contrato (sin doble conteo)');

 -- Beneficio ya utilizado en el año.
 PERFORM public.t_ok(public.t_err($q$SELECT public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000004', 100, 'c0000000-0000-0000-0000-000000000001'), public.t_promo(100))$q$) LIKE 'PROMOCION_NO_ELEGIBLE / limite_utilizado', 'beneficio ya utilizado rechazado');

 -- Monto fijo mayor al importe: nunca negativo.
 r := public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000005', 20, C1), public.t_promo(20, 'b0000000-0000-0000-0000-000000000002'));
 PERFORM public.t_ok((r->>'descuento')::numeric=20 AND (r->>'total')::numeric=0, 'descuento fijo topado al importe');

 -- Inactiva, cliente excluido, sin cumpleaños confirmado.
 PERFORM public.t_ok(public.t_err($q$SELECT public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000006', 100, 'c0000000-0000-0000-0000-000000000001'), public.t_promo(100, 'b0000000-0000-0000-0000-000000000003'))$q$) LIKE '%inactiva', 'promoción inactiva rechazada');
 PERFORM public.t_ok(public.t_err($q$SELECT public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000006', 100, 'c0000000-0000-0000-0000-000000000002'), public.t_promo(100))$q$) LIKE '%clasificacion_no_elegible', 'cliente excluido no recibe beneficio');
 PERFORM public.t_ok(public.t_err($q$SELECT public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000006', 100, 'c0000000-0000-0000-0000-000000000003'), public.t_promo(100))$q$) LIKE '%sin_cumpleanos_confirmado', 'sin cumpleaños confirmado rechazado');

 -- Promoción modificada durante la creación: versión e importes distintos.
 r2 := public.t_promo(100, 'b0000000-0000-0000-0000-000000000002');
 UPDATE public.promociones SET descuento_valor = 25 WHERE id='b0000000-0000-0000-0000-000000000002';
 PERFORM public.t_ok(public.t_err(format('SELECT public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload(%L, 100, %L), %L)', 'd0000000-0000-0000-0000-000000000006', 'c0000000-0000-0000-0000-000000000003', r2)) = 'PROMOCION_CAMBIO / version', 'promoción modificada exige revisar importes');
 PERFORM public.t_ok(public.t_err(format('SELECT public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload(%L, 100, %L), %L)', 'd0000000-0000-0000-0000-000000000006', 'c0000000-0000-0000-0000-000000000003', public.t_promo(100,'b0000000-0000-0000-0000-000000000002') || '{"descuento":30}')) = 'PROMOCION_CAMBIO / importes', 'importe distinto al mostrado exige revisar');
 PERFORM public.t_ok((SELECT version=2 FROM public.promociones WHERE id='b0000000-0000-0000-0000-000000000002') AND (SELECT (condiciones->>'descuento_valor')::numeric=30 FROM public.promocion_usos WHERE promocion_id='b0000000-0000-0000-0000-000000000002'), 'editar la promoción no altera el uso histórico');

 -- Idempotencia: misma clave → mismo contrato, nada duplicado.
 r := public.crear_contrato_transaccional('20000000-0000-0000-0000-000000000001', public.t_payload('d0000000-0000-0000-0000-000000000007', 80, 'c0000000-0000-0000-0000-000000000003', 10), NULL);
 r2 := public.crear_contrato_transaccional('20000000-0000-0000-0000-000000000001', public.t_payload('d0000000-0000-0000-0000-000000000007', 80, 'c0000000-0000-0000-0000-000000000003', 10), NULL);
 PERFORM public.t_ok(r->>'numero_contrato' = r2->>'numero_contrato' AND (r2->>'repetido')::boolean AND (SELECT count(*)=1 FROM public.alquileres WHERE numero_contrato=r->>'numero_contrato') AND (SELECT count(*)=1 FROM public.alquiler_pagos WHERE numero_contrato=r->>'numero_contrato'), 'reintento idempotente');

 -- Fallo intermedio (segundo disfraz no disponible) → rollback completo, beneficio no consumido.
 n := (SELECT count(*) FROM public.alquileres);
 PERFORM public.t_ok(public.t_err($q$SELECT public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000008', 100, 'c0000000-0000-0000-0000-0000000000c9', 10, 'd0000000-0000-0000-0000-000000000001'), public.t_promo(100))$q$) = 'Disfraz no disponible', 'fallo en el segundo disfraz');
 PERFORM public.t_ok((SELECT count(*) FROM public.alquileres)=n AND NOT EXISTS(SELECT 1 FROM public.promocion_usos WHERE cliente_id='c0000000-0000-0000-0000-0000000000c9') AND NOT EXISTS(SELECT 1 FROM public.alquileres WHERE disfraz_id='d0000000-0000-0000-0000-000000000008'), 'rollback completo: sin filas, pagos ni beneficio');

 -- A cuenta mayor al neto rechazado.
 PERFORM public.t_ok(public.t_err($q$SELECT public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000009', 100, 'c0000000-0000-0000-0000-000000000003', 150), NULL)$q$) = 'A cuenta no puede ser mayor al total', 'adelanto mayor al total rechazado');

 -- Anulación: beneficio retenido, no liberado.
 UPDATE public.alquileres SET estado='anulado' WHERE promocion_uso_id IS NOT NULL AND cliente_id=C1 AND descuento=13.33;
 PERFORM public.t_ok((SELECT estado='anulado_retenido' FROM public.promocion_usos WHERE descuento=13.33), 'anulación retiene el beneficio');

 -- Borrado definitivo bloqueado desde el primer paso.
 PERFORM public.t_ok(public.t_err($q$DELETE FROM public.alquiler_pagos WHERE numero_contrato IN (SELECT numero_contrato FROM public.promocion_usos)$q$) LIKE '%beneficio comercial%', 'borrado de pagos con beneficio bloqueado');
 PERFORM public.t_ok(public.t_err($q$DELETE FROM public.alquileres WHERE cliente_id='c0000000-0000-0000-0000-000000000001'$q$) LIKE '%beneficio comercial%', 'borrado de alquileres con beneficio bloqueado');
 PERFORM public.t_ok(public.t_err($q$DELETE FROM public.clientes WHERE id='c0000000-0000-0000-0000-000000000001'$q$) LIKE '%foreign key%', 'borrado del cliente bloqueado');
END $$;

-- Permisos: usuario sin rol de personal.
SET test.uid = '00000000-0000-0000-0000-0000000000ff';
SELECT public.t_ok(public.t_err($q$SELECT public.crear_contrato_transaccional(gen_random_uuid(), public.t_payload('d0000000-0000-0000-0000-000000000010', 100), NULL)$q$) = 'No autorizado', 'usuario no autorizado rechazado');
