# Registrar el pago del saldo pendiente (caso contrato N° 000381)

## Situación verificada

El contrato **000381** está así en la base de datos:

- Total: S/ 90.00 · A cuenta: S/ 45.00 · **Resta: S/ 45.00**
- Medio de pago: YAPE · Estado: devuelto (devolución registrada el 24/08)

Hoy **no existe forma de registrar el pago final**: el campo "a cuenta" solo se llena al crear el contrato en el wizard, y en el detalle del alquiler es de solo lectura. Tampoco hay historial de pagos, así que un contrato cobrado por completo sigue mostrando "Resta S/ 45.00" para siempre.

## Propuesta

Registrar pagos como **historial**, no como un número que se sobrescribe. Así queda trazabilidad de quién cobró, cuándo y con qué medio.

1. Nueva tabla de pagos por contrato: monto, medio de pago (efectivo, YAPE, PLIN, VISA, transferencia), fecha, usuario que registró y nota opcional.
2. En el detalle del alquiler (botón **Ver**), nuevo bloque **Pagos**:
   - Resumen: Total / Pagado / **Resta**
   - Lista de pagos registrados (fecha, monto, medio, usuario)
   - Botón **Registrar pago** con monto (precargado con el saldo restante), medio de pago y nota.
   - El botón se oculta cuando el saldo es 0; no se permite cobrar más del total salvo confirmación explícita.
3. El pago inicial ("a cuenta") de contratos existentes se muestra como primer movimiento del historial, para que contratos antiguos como el 000381 se vean correctos sin migrar datos.
4. Al registrar el pago, el listado de Alquileres refleja el saldo real (Resta S/ 0.00 en el caso del 000381).

### Impacto en el PDF del contrato

El PDF se genera al firmar **ACEPTADO** (creación del contrato). En ese momento solo existe el pago inicial "a cuenta"; los pagos de saldo ocurren después, en la entrega o posteriormente. Por tanto **la generación normal del PDF no cambia**: seguirá mostrando Total / A cuenta / Resta con los valores del momento de firma, tal como hoy.

El PDF solo reflejaría el saldo pagado si se **regenera** deliberadamente después de registrar el pago (acción que ya existe para otros casos, p.ej. al editar datos del cliente). En ese caso la columna "RESTA" mostraría S/ 0.00. No se regenera automáticamente: el contrato firmado queda como evidencia del acuerdo original, y la saldación queda registrada en el historial de pagos del detalle.
5. Los pagos solo se pueden anular (no borrar), dejando registro del motivo — igual criterio que el resto del aplicativo.

Para el caso concreto del 000381: una vez implementado, se abre el contrato → Registrar pago → S/ 45.00 → medio de pago real → queda saldado.

## Detalle técnico

- Migración: tabla `public.alquiler_pagos` (`alquiler_id` o `numero_contrato`, `monto numeric`, `medio_pago text`, `nota text`, `anulado boolean`, `motivo_anulacion text`, `user_id`, timestamps), con GRANTs para `authenticated`/`service_role`, RLS habilitado y políticas alineadas a las de `alquileres` (lectura para usuarios autenticados, inserción con `user_id = auth.uid()`, sin DELETE).
- El pago se asocia al **contrato completo** (`numero_contrato`), no a cada disfraz, coherente con el manejo multi-disfraz actual: total y a_cuenta ya se replican por fila.
- `useAlquileres.ts`: hook `useAlquilerPagos(numero_contrato)` + mutación `registrarPago`, invalidando `["alquileres"]` y `["alquiler", id]`.
- `AlquilerDetailDialog.tsx`: reemplazar las líneas estáticas de "A cuenta / Resta" por el bloque de pagos con el diálogo de registro.
- `Alquileres.tsx`: la columna "Resta" pasa a calcularse como `total - (a_cuenta + pagos)`; se puede resolver con una vista o un agregado en la consulta de la tabla para no hacer N consultas.
- Sin cambios en firmas, RECIBÍ, cancelación, traslados ni Kommo.

## Decisión pendiente

Alternativa más simple si prefieres rapidez sobre trazabilidad: permitir editar el campo "a cuenta" desde el detalle y punto. No deja historial ni auditoría de cobros; no es lo recomendado.
