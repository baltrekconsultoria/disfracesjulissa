# Pagos del contrato y sello CANCELADO en el PDF

## Situación actual

El contrato guarda solo dos cifras: **TOTAL** y **A CUENTA**, y el PDF calcula "RESTA" restando una de la otra. No existe historial de pagos: si el cliente completa el saldo al recoger, no hay dónde registrarlo ni cómo certificar en el contrato que quedó cancelado.

## Cómo va a funcionar

### 1. Historial de pagos por contrato
Cada contrato tendrá una lista de pagos (monto, medio de pago, fecha, quién lo registró y nota opcional). El primer pago (lo que el cliente deja al reservar) se crea solo, con lo que hoy se guarda como "a cuenta".

En todo momento el sistema calcula: **Total · Pagado · Saldo**, y el estado de pago:
- **PENDIENTE** — no ha pagado nada
- **PARCIAL** — pagó una parte
- **CANCELADO** — pagado al 100%

### 2. Registrar pagos desde donde ocurre la caja
- **Al crear el contrato**: se puede marcar "Pagó todo" y el contrato nace CANCELADO.
- **En el detalle del contrato**: botón "Registrar pago", con atajo "Cancelar saldo (S/ X)" que llena el monto exacto.
- **Al entregar (RECIBÍ)**: si queda saldo, aviso visible y el mismo botón para cobrarlo antes de firmar la entrega.

Puede registrar pagos cualquier usuario con permiso de alquileres. Un pago mal registrado se anula (no se borra): queda tachado en el historial con motivo y autor.

### 3. El PDF certifica la cancelación
- Cuando el saldo llega a cero, el contrato se imprime con un **sello grande en diagonal "CANCELADO"** sobre el cuerpo del documento, más la fecha de cancelación.
- Si aún hay saldo, se imprime el sello **"PENDIENTE DE PAGO"** con el monto que falta, para que nadie lo confunda.
- El bloque de montos pasa de TOTAL / A CUENTA / RESTA a **TOTAL / PAGADO / SALDO**, y debajo aparece el detalle de pagos (fecha, medio, monto).
- El PDF se **regenera** con el sello cuando se cobra. El contrato no cambia de identidad ni de número: solo refleja los pagos. (El enlace que ya recibió el cliente no se reenvía en este paso.)

### 4. Casuísticas contempladas (alquiler de disfraces)
- Paga todo de una en la reserva → nace CANCELADO.
- Deja adelanto y cancela al recoger → sello CANCELADO con dos pagos listados.
- Paga en varias veces y por distintos medios (efectivo, Yape, transferencia) → cada pago con su medio; el "medio de pago" del contrato muestra los usados.
- Paga de más → se bloquea el registro por encima del saldo y se indica el vuelto a entregar.
- Cambia el total del alquiler después de un pago → el saldo se recalcula solo y el sello cambia de estado.
- Pago mal digitado → anulación con motivo, sin perder el rastro.
- Contrato anulado con dinero recibido → se muestra como "pagado sobre contrato anulado" para su devolución manual; el sello del PDF dice ANULADO.
- Contrato con varios disfraces → el total y los pagos son del contrato completo, no de cada disfraz.
- La garantía sigue siendo independiente: no se suma al pagado ni cancela el contrato.

## Detalle técnico

- **Migración**: tabla `alquiler_pagos` (`numero_contrato` FK a `contratos`, `monto numeric(10,2) > 0`, `medio_pago text`, `nota text`, `registrado_por uuid`, `anulado_at`, `anulado_por`, `motivo_anulacion`, timestamps) con GRANT a `authenticated`/`service_role`, RLS: lectura a autenticados, inserción/actualización con `has_permission(auth.uid(),'alquileres','write')`, sin DELETE. Trigger de auditoría igual que el resto de tablas.
- **Backfill**: un pago inicial por contrato a partir de `alquileres.a_cuenta` (valor distinto de cero, primera fila del contrato), con `medio_pago` y fecha de creación del alquiler.
- **Sincronía**: trigger que, tras insertar/anular un pago, actualiza `alquileres.a_cuenta` de todas las filas del contrato con el total pagado (mantiene compatible todo lo existente, incluido Kommo).
- **Frontend**: `src/hooks/useAlquilerPagos.ts` (listar, registrar, anular), `src/lib/pagos.ts` (`totalPagado`, `saldo`, `estadoPago`, validación de monto y redondeo a 2 decimales), diálogo `RegistrarPagoDialog.tsx`, bloque de pagos en `AlquilerDetailDialog.tsx`, aviso + atajo en `EntregaRecibiDialog.tsx`, casilla "Pagó todo" en `AlquilerWizard.tsx`.
- **PDF** (`ContractPDF.ts`): `drawMontosRow` pasa a TOTAL / PAGADO / SALDO; nueva tabla compacta de pagos; función `drawSelloEstadoPago` con texto rotado ~30°, tamaño ~48pt y transparencia baja (CANCELADO / PENDIENTE DE PAGO / ANULADO) dibujada sobre cada página.
- **Tests** (`src/test/pagos.test.ts`): sumas con decimales, saldo cero exacto, rechazo de sobrepago y de monto ≤ 0, anulación que devuelve el contrato a PARCIAL, total editado tras pagos, contrato multi-disfraz.
- Sin cambios en Edge Functions, secrets ni Kommo.
