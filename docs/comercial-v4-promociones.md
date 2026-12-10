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

---

# Etapa 2 — Integración con Alquileres y Contratos (desarrollada, NO activada)

## Estado
| Pieza | Estado |
|---|---|
| RPC `crear_contrato_transaccional` + columnas `importe_original`/`descuento`/`promocion_uso_id` + idempotencia + triggers (`docs/comercial-v4/sql/02_contrato_transaccional.sql`) | Preparada y probada en PostgreSQL aislado. **No aplicada en remoto.** |
| Refactor `_clasificacion_comercial_base` (`docs/comercial-v4/sql/01_clasificacion_base.sql`) | Preparado, no aplicado. Comparar antes con la definición remota. |
| Asistente: panel de promociones, clave de idempotencia, selección única | En código; selección deshabilitada (`CREACION_TRANSACCIONAL_HABILITADA = false`). |
| PDF: TOTAL con «original − DSCTO» desde importes guardados | En código; sin efecto hasta que existan las columnas. |
| Borrado definitivo de clientes: rechazo previo si hay beneficios | **Desplegado** (`admin-delete-cliente`, solo bloquea; hoy no hay beneficios). |

## Decisiones
- **Transacción**: una RPC crea todas las filas, traslados, movimientos, pago inicial, uso del beneficio y registro de idempotencia. Cualquier error revierte todo (antes un disfraz fallido dejaba el contrato a medias).
- **Fuera de la transacción**: PDF, envío a Kommo (`dispararEnvioKommo`) y firma RECIBÍ; solo se ejecutan tras el éxito de la RPC, con los mecanismos existentes.
- **Dinero**: `numeric(10,2)` y `round(…,2)` en el servidor; el descuento nunca supera el importe; la garantía nunca entra en la base.
- **Multidisfraz**: el contrato repite en cada fila `total` (neto), `importe_original` y `descuento`, igual que hoy `total`/`a_cuenta`; las métricas ya toman el total una vez por contrato, así que no hay doble conteo. Un solo `promocion_usos` por contrato (índice único).
- **Concurrencia**: candado `pg_advisory_xact_lock(promoción, cliente, periodo)` + `FOR SHARE` sobre la promoción y el cliente.
- **Cambio durante la creación**: si la versión o los importes difieren de lo mostrado → `PROMOCION_CAMBIO`; el asistente pide revisar, nunca cambia el importe en silencio.
- **Anulación**: el uso pasa a `anulado_retenido` (no se libera). **Historial**: el uso guarda la versión y un snapshot de las condiciones.
- **Correcciones contractuales** solo cambian identidad; no tocan importes.
- **Borrado**: triggers BEFORE DELETE en `alquileres`, `alquiler_pagos`, `kommo_envios`, `contrato_correcciones` + FK RESTRICT + rechazo previo en la función de borrado.

## Pruebas
- `bash scripts/v4-pg-test/run.sh` (PostgreSQL 16 efímero en /tmp, esquema sintético): 23 comprobaciones + concurrencia real con dos sesiones (la segunda espera el candado y es rechazada con `limite_utilizado`; un único uso registrado).
- Vitest: `promocionesV4` (13) y `contratoTransaccionalV4` (5); suite completa 914/914.

## Para activar (requiere autorización específica)
1. Comparar `pg_get_functiondef` remoto de `clasificacion_comercial_clientes` con 0017 y aplicar 01 y 02 como migraciones.
2. Añadir `importe_original, descuento` a las consultas de alquileres usadas por el PDF/Kommo/detalle.
3. Cambiar `CREACION_TRANSACCIONAL_HABILITADA` a true y publicar.

## Checklist de QA funcional posterior
- [ ] Contrato sin promoción idéntico al actual (PDF, Kommo, pagos).
- [ ] Promoción QA activa solo para un cliente QA; descuento visible en el asistente y en el PDF.
- [ ] Segundo contrato del mismo cliente rechazado; editar la promoción durante el asistente muestra el aviso.
- [ ] Pago parcial, anulación de pago y saldo sobre el neto.
- [ ] Anular el contrato → beneficio `anulado_retenido`.
- [ ] Intentar borrar al cliente QA → rechazado sin borrados parciales.
- [ ] Desactivar la promoción QA.

## Riesgos pendientes
- El refactor de clasificación cambia la función pública a SECURITY DEFINER (mismo control de admin).
- Los operadores no ven la categoría en el asistente (es solo admin); el servidor la revalida.
- Ventana residual: un beneficio creado entre el chequeo previo y los borrados de la función de borrado; los triggers detienen el primer borrado del contrato afectado, pero filas de otros contratos borradas antes no se recuperan. Solución definitiva: mover el borrado definitivo a una única transacción SQL.
- `cliente_cumpleanos`/`cumpleanos_solicitudes` siguen con CASCADE (previo, no modificado).
- PR #12 no se fusionó ni se usó.
