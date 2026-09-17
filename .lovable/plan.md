# Contrato 000454: el adelanto no quedó registrado

## Qué pasó

En el contrato 000454 el adelanto de S/ 40 sí se guardó en el campo "a cuenta" del alquiler, pero **no se creó el pago** en el historial de pagos. Por eso la ventana de RECIBÍ calcula el saldo desde los pagos y muestra "Pagado S/ 0.00 · Saldo S/ 100.00".

Causa confirmada: la tabla de pagos solo permite escribir a quien tenga el permiso explícito de "alquileres / escritura". El usuario que creó el contrato (BALTREK COMPANY) entra como administrador, pero no tiene ese permiso asignado, y la regla de pagos —a diferencia de la de alquileres— no reconoce al administrador. El alquiler se creó bien, el pago fue rechazado, y el error se descartó en silencio, así que nadie lo notó.

Hoy hay 2 contratos con esa diferencia (adelanto cobrado sin pago registrado), incluido 000454.

## Corrección

1. **Permisos de pagos**: igualar las reglas de la tabla de pagos a las de alquileres, de modo que un administrador también pueda registrar y anular pagos, además de quien tenga el permiso de escritura.
2. **No perder errores en silencio**: al crear el contrato y al reconciliar el adelanto, si el pago no se puede guardar, se avisa en pantalla con un mensaje claro en vez de continuar como si todo hubiera salido bien.
3. **Reparar lo existente**: crear el pago faltante en los 2 contratos afectados (monto = adelanto ya registrado, nota "PAGO INICIAL — REGISTRO REGULARIZADO"), para que 000454 quede con Pagado S/ 40 y Saldo S/ 60.

## Detalles técnicos

- Migración: reemplazar `pagos_insert_permiso` y `pagos_update_permiso` en `public.alquiler_pagos` por `has_role(auth.uid(),'admin') OR has_permission(auth.uid(),'alquileres','write')`; misma ampliación para el SELECT no es necesaria (ya es abierto a autenticados).
- `src/hooks/useAlquileres.ts`: comprobar el `error` de los dos `insert` en `alquiler_pagos` (creación del grupo y reconciliación en `useGenerarContrato`) y propagar/toast en lugar de ignorarlo.
- Regularización de datos vía inserción de los pagos faltantes; el trigger `fn_sync_a_cuenta_contrato` recalculará `a_cuenta` con el mismo valor, sin efectos colaterales.
- Tests: caso en `src/test/pagos.test.ts` no aplica al RLS; se valida con verificación directa de los 2 contratos tras la regularización.
