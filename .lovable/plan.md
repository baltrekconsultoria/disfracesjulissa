# Pagos bloqueados: saldo incorrecto en 000454 y error al registrar pago

## Qué está pasando (causa confirmada)

La tabla de pagos solo acepta escrituras de quien tenga el permiso explícito "alquileres / escritura". El usuario que atendió el contrato 000454 (BALTREK COMPANY) entra como **administrador**, pero no tiene ese permiso asignado, y la regla de pagos —a diferencia de la de alquileres— **no reconoce al administrador**.

Consecuencias observadas:

- Al crear 000454 se guardó el adelanto de S/ 40 en el campo "a cuenta" del alquiler, pero el pago fue rechazado y el error se descartó en silencio. Por eso la entrega muestra "Pagado S/ 0.00 · Saldo S/ 100.00" en vez de S/ 60.
- Al intentar cobrar desde la ventana de entrega aparece el aviso "new row violates row-level security policy for table alquiler_pagos": es el mismo bloqueo, aquí sí visible.

Hoy hay 2 contratos con adelanto cobrado y sin pago registrado (uno es 000454).

## Corrección

1. **Permisos**: igualar las reglas de la tabla de pagos a las de alquileres, de modo que pueda registrar y anular pagos tanto un administrador como quien tenga permiso de escritura en alquileres.
2. **Nada en silencio**: al crear el contrato y al ajustar el adelanto, si el pago no se guarda se muestra un aviso claro en pantalla en vez de continuar como si todo hubiera salido bien.
3. **Mensaje entendible**: traducir el error técnico de permisos a "No tienes permiso para registrar pagos en alquileres".
4. **Regularizar lo existente**: crear el pago faltante en los 2 contratos afectados, con nota "PAGO INICIAL — REGISTRO REGULARIZADO". 000454 quedará con Pagado S/ 40 y Saldo S/ 60.

## Pruebas que haré

- Contrato nuevo con adelanto parcial → el pago aparece en el historial y el saldo es correcto en la entrega y en el PDF.
- Contrato nuevo con "Pagó todo" → saldo cero y sello CANCELADO en el PDF.
- Cobrar el saldo desde la ventana de entrega → sin error, el aviso rojo desaparece y el estado pasa a CANCELADO.
- Intento de cobrar de más → se rechaza con mensaje claro.
- Anular un pago → el saldo vuelve a subir y el PDF vuelve a PENDIENTE.
- Usuario sin permisos de alquileres → sigue sin poder registrar pagos, ahora con mensaje entendible.
- Verificación en base de los 2 contratos regularizados; pruebas automáticas, revisión de tipos y compilación.

## Detalles técnicos

- Migración: recrear `pagos_insert_permiso` y `pagos_update_permiso` en `public.alquiler_pagos` con `has_role(auth.uid(),'admin') OR has_permission(auth.uid(),'alquileres','write')`.
- `src/hooks/useAlquileres.ts`: comprobar el `error` de los dos `insert` en `alquiler_pagos` (creación del grupo y reconciliación en `useGenerarContrato`) y avisar en vez de ignorarlo.
- `src/hooks/useAlquilerPagos.ts`: mapear el error `42501` / "row-level security" a un mensaje en español.
- Regularización de datos con inserción de los pagos faltantes; el trigger `fn_sync_a_cuenta_contrato` recalcula `a_cuenta` con el mismo valor, sin efectos colaterales.
- Verificación en el preview con sesión real (Playwright) para el flujo de cobro en la entrega.
