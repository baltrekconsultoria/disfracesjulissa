# Comercial V4 — Promociones y descuento por cumpleaños (etapa 1)

## Auditoría financiera (lectura de código y base)
- **Importes**: el total del contrato se calcula en el navegador (`AlquilerWizard`): suma de `precio_alquiler` de los disfraces, editable a mano. Se guarda en `alquileres.total` / `a_cuenta`, repetido en cada fila del contrato.
- **Multidisfraz**: varias filas `alquileres` comparten `numero_contrato`; la cabecera de identidad está en `contratos`.
- **Pagos y saldos**: `alquiler_pagos` (con anulación lógica); `src/lib/pagos.ts` (`round2`, `saldo`, `estadoPago`); trigger `fn_sync_a_cuenta_contrato`.
- **Garantías**: campos `garantia*` en `alquileres`, fuera del total.
- **Descuentos**: no existe ningún campo de descuento.
- **Creación**: inserciones directas desde el navegador (`useCreateAlquiler`), sin RPC atómica.
- **PDF/Kommo**: `ContractPDF.ts` imprime total/a cuenta/resta; Kommo recibe el PDF.
- **Anulación/corrección**: `cancelar_alquiler_contrato`, `corregir_identidad_contrato`.
- **PR #9**: no accesible desde aquí (repositorio privado); no se reutilizó.
- **Borrado de clientes**: `cliente_cumpleanos` y `cumpleanos_solicitudes` usan ON DELETE CASCADE (riesgo previo). Las tablas nuevas usan **RESTRICT**.

## Implementado
- Tablas `promociones` (versión que sube al cambiar condiciones, se crean inactivas) y `promocion_usos` (snapshot de condiciones, importe original, descuento, estado `aplicado|anulado_retenido|restituido`, un uso vigente por contrato). Lectura: personal activo; escritura de promociones: solo admin; `promocion_usos` sin escritura desde la app.
- Motor puro `src/lib/comercial/promociones.ts`: vigencia, mes de cumpleaños en America/Lima (29/02 válido en febrero), solo cumpleaños confirmado, clientes en revisión/excluidos sin beneficios segmentados, límite por año o vigencia, uso anulado retenido, descuento solo sobre alquiler con tope en el importe, no acumulable.
- Sección «Promociones» en Clientes y promociones (crear, activar/desactivar, historial). **No hay promociones creadas.**

## Probado
`src/test/promocionesV4.test.ts` (13 pruebas, datos sintéticos).

## Pendiente de autorización (cambios financieros sensibles)
1. RPC `crear_contrato_con_beneficio` (SECURITY DEFINER) que cree las filas de alquiler, revalide con las mismas reglas del motor y registre el uso en la misma transacción, con bloqueo `pg_advisory_xact_lock(cliente, promoción, periodo)` para concurrencia. Requiere migrar la creación del contrato del navegador a la RPC.
2. Columnas nuevas en `alquileres` (o cabecera `contratos`): `importe_original`, `descuento`, `promocion_uso_id`; `total` pasa a ser el neto.
3. `ContractPDF.ts`: mostrar importe original, promoción y descuento.
4. Selector de beneficio en el asistente (paso de pago).
5. Política de anulación: hoy el uso pasa a `anulado_retenido` (no se libera). `restituido` solo por decisión administrativa aprobada.
6. Reglas iniciales (10 % cumpleaños, 1 por año) son propuestas, no aprobadas.
