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

---

# Etapa 3 — Cierre técnico (sin aplicar en producción)

## Compatibilidad con producción (consultas de solo lectura, 10/12/2026)
- `clasificacion_comercial_clientes`: cuerpo remoto **idéntico** a 0017 (md5 sin espacios `0027f7fc…` en ambos); SECURITY INVOKER. El archivo 01 aplica sin diferencias.
- `alquileres`: solo `total`/`a_cuenta` numéricos; `importe_original`, `descuento`, `promocion_uso_id` **no existen** (pendiente de 02). `numero_contrato` usa `lpad(nextval('contrato_seq'),6,'0')`, igual que la RPC.
- Funciones remotas: existen `corregir_identidad_contrato` (solo snapshots de identidad) y `cancelar_alquiler_contrato`; no existen `crear_contrato_transaccional`, `_clasificacion_comercial_base` ni `eliminar_cliente_definitivo`.
- Triggers remotos en alquileres: asegurar/sellar identidad, auditoría, disponibilidad, sincronía con disfraz; en pagos: `trg_alquiler_pagos_sync`. La RPC inserta por la tabla, así que todos siguen actuando.
- Migraciones: 22 aplicadas = 22 archivos en `drizzle/migrations` (0000–0021). Pendientes: solo los tres archivos de `docs/comercial-v4/sql`.
- `kommo_devolucion_outbox.estado` en curso: `pendiente|procesando|verificacion_pendiente` (usado por el borrado).

## Integración financiera
`total` guarda el **neto**, así que pagos posteriores, pagos parciales, anulación de pagos, saldo, historial, ficha comercial, indicadores y `metricas_comerciales_2a` (que toma el total una vez por contrato) usan el importe final sin cambios de código. La garantía es una columna aparte, nunca descontada. Los contratos históricos tienen `importe_original/descuento = NULL` y se comportan exactamente igual. Las consultas del PDF/Kommo usan `select("*")`, así que leerán las columnas nuevas al aplicarse 02.

## Correcciones contractuales (03)
Con beneficio aplicado se bloquea (mensaje `CONTRATO_CON_BENEFICIO`, que indica anular y crear un contrato nuevo): cambiar total/importe/descuento, cliente, titular, disfraz o añadir disfraces. Siguen permitidos: corrección de identidad, estados, firmas, fechas, garantía y pagos. El beneficio nunca se recalcula ni se libera.

## Borrado definitivo (03)
`eliminar_cliente_definitivo` hace todo en una transacción, bloquea al cliente con `FOR UPDATE` (espera a cualquier creación con beneficio en curso) y **rechaza sin borrar nada** si hay: alquileres en curso, beneficios, cumpleaños, solicitudes de cumpleaños, marcas de clasificación, envíos Kommo o devoluciones Kommo en curso. No usa CASCADE ni cambia retención. Paso independiente pendiente: que `admin-delete-cliente` llame a esta función con el token del administrador (hoy usa pasos sucesivos + el rechazo previo ya desplegado).

## Pruebas
- `bash scripts/v4-pg-test/run.sh`: **42 comprobaciones** (las 23 anteriores + 19 nuevas) y **2 carreras reales** (dos operadores con el mismo beneficio; borrado mientras se consume un beneficio → el borrado espera y se rechaza, nada se pierde). Incluye la definición real de contrato válido de 0017 para las métricas.
- PDF sintético (`scripts/v4-pg-test/pdf_sintetico.py`, en el navegador con el generador real): `evidencias/pdf-con-descuento.png` (TOTAL S/ 120.00, «S/ 133.33 − DSCTO S/ 13.33», pagado 50, saldo 70, garantía S/ 100) y `evidencias/pdf-sin-descuento.png` (igual que antes). El documento de Kommo usa el mismo bloque de importes.
- Vitest completo sin regresiones.

## Procedimiento de despliegue (requiere autorización)
**Previo**: ninguna promoción activa; `CREACION_TRANSACCIONAL_HABILITADA=false`; volver a comprobar el md5 de clasificación; respaldo/exportación de `alquileres`, `alquiler_pagos`, `promocion_usos`.
1. Migración con `01_clasificacion_base.sql`. Verificar que la ficha comercial y la clasificación muestran los mismos conteos.
2. Migración con `02_contrato_transaccional.sql`. Verificar: las columnas nuevas son NULL en todos los históricos; la función existe; `select count(*) from contrato_creaciones` = 0.
3. Migración con `03_correcciones_y_borrado.sql`.
4. Edge: `admin-delete-cliente` → llamar a `eliminar_cliente_definitivo` (tarea independiente) y desplegar.
5. Frontend: `CREACION_TRANSACCIONAL_HABILITADA=true`; publicar.
**Posterior**: crear un contrato QA sin promoción (idéntico al actual), luego el checklist de QA.
**Recuperación**: volver el interruptor a false y publicar (el asistente vuelve al flujo histórico; las columnas nuevas son inertes). Las migraciones son aditivas; para revertir funciones/triggers, una migración nueva que haga `DROP TRIGGER`/`DROP FUNCTION` de lo creado en 02/03 y restaure la clasificación de 0017. Nunca borrar `promocion_usos`.

## Riesgos residuales
- Hasta el paso 4, el borrado sigue siendo por pasos (protegido por el rechazo previo y los triggers de 02).
- Los operadores no ven la clasificación en el asistente; la valida el servidor.
- Rechazar el borrado de clientes con cumpleaños o marcas es más estricto que hoy; si se quiere permitir, requiere una política de retención aprobada.
- `cliente_cumpleanos`/`cumpleanos_solicitudes` mantienen su CASCADE histórico (no modificado).

## Revisión final previa al despliegue (10/12/2026)

Versión candidata: `2ff60be` + corrección de esta revisión (incluye `f10589f`, `f318a81`, `2ff60be`).

Migraciones pendientes (en este orden, cada una depende de la anterior): `docs/comercial-v4/sql/01_clasificacion_base.sql` → `02_contrato_transaccional.sql` (necesita `_clasificacion_comercial_base` de 01) → `03_correcciones_y_borrado.sql` (necesita columnas y `promocion_usos` de 02).

Defecto corregido: un alta o edición directa de `alquileres` podía guardar `descuento`/`importe_original`/`promocion_uso_id` sin consumir beneficio. 03 ahora lo rechaza (`DESCUENTO_SIN_BENEFICIO`) fuera de `crear_contrato_transaccional`. Arnés aislado: 44 comprobaciones + 2 carreras OK.

Decisiones abiertas: (1) las fechas de recojo/devolución siguen editables en contratos con beneficio; la elegibilidad usa la fecha de creación del contrato, no la del alquiler; Baltrek debe confirmar esa regla. (2) Al volver al registro anterior, "Generar contrato" reenvía `total`; si alguien lo cambia en un contrato con beneficio, el servidor lo rechaza (no se pierde nada, pero el operador ve un error). (3) Borrado definitivo sin conectar al botón hasta aprobar la conservación de datos.

GO/NO-GO: A (migraciones) GO técnico tras autorización; B (funciones) no hay funciones nuevas que desplegar; C (activar registro) NO-GO hasta probar el asistente en pantalla con sesión real y decidir (1); D (publicar) GO solo con el interruptor apagado.

## Despliegue controlado (10/12/2026)

Autorizado: migraciones + publicación de la interfaz, registro transaccional apagado.

- Base previa: 22 migraciones = archivos 0000–0021; `clasificacion_comercial_clientes` idéntica a 0017.
- Aplicadas: `0022_comercial_v4_01_clasificacion_base`, `0023_comercial_v4_02_contrato_transaccional`, `0024_comercial_v4_03_correcciones_y_borrado`; contenido idéntico a `docs/comercial-v4/sql/01–03` de `26e9024`. Historial: 25.
- Verificado tras aplicar: contratos (1013 filas) y pagos (655, S/ 59 526.68) con huellas idénticas antes/después (importes, a cuenta, garantía, estado, fechas); 0 filas con descuento; 0 promociones activas; 0 usos.
- Clasificación: cuerpo de `_clasificacion_comercial_base` idéntico al de 0017 sin la comprobación de rol; la pública sigue exigiendo admin.
- Permisos: `_clasificacion_comercial_base` y `_promocion_motivo` sin ejecución para anon/authenticated (denegado comprobado); `crear_contrato_transaccional` y `eliminar_cliente_definitivo` solo authenticated (verifican personal activo/admin dentro); `contrato_creaciones` con RLS sin políticas.
- Disparadores presentes: protección de contratos con beneficio (incluye `DESCUENTO_SIN_BENEFICIO`), titular, anulación retenida, 4 bloqueos de borrado.
- App: `CREACION_TRANSACCIONAL_HABILITADA = false`; el asistente usa el flujo actual y muestra «Las promociones todavía no pueden aplicarse a contratos». Borrado definitivo sin botón. Sin funciones nuevas que desplegar.
- Pendiente: validación visual de Baltrek con sesión de administrador; regla de fechas y elegibilidad.

## Corrección 11/12/2026 — Elegibilidad en el asistente

**Defecto (QA visual productivo):** cliente ALEXIS CASAS (ocasional, cumpleaños 10/12), promoción CUMPLEAÑOS 10 % activa con segmentos guardados `vip, frecuente, regular, nuevo, ocasional, inactivo, sin_operaciones`, vigencia 10/12–31/12/2026. El asistente mostraba «Segmento no elegible».

**Causa confirmada:** `PromocionContratoPanel.tsx` evaluaba en el navegador con `categoria: null`; con segmentos no vacíos, la regla `segmentos.length && !categoria` devuelve `segmento_no_elegible`. El servidor sí usaba la categoría real.

**Corrección:** RPC de solo lectura `elegibilidad_promociones_cliente(p_cliente, p_importe)` (migración 0025, archivo `docs/comercial-v4/sql/04_elegibilidad_asistente.sql`): personal activo, misma fecha Lima, misma categoría (`_clasificacion_comercial_base`), mismo `_promocion_motivo` y mismo cálculo de descuento que `crear_contrato_transaccional`. Devuelve solo elegibilidad, motivo e importes; nunca la categoría. El asistente muestra el «Descuento potencial (no aplicado)» aparte del «Total del contrato», y un error de consulta se muestra como tal («No se pudo comprobar…»), nunca como ausencia de beneficios. El registro transaccional sigue apagado.

**Pruebas:** arnés PostgreSQL aislado (`scripts/v4-pg-test/40_elegibilidad_tests.sql`): ocasional/VIP/excluido/pendiente de revisión con y sin segmentos, sin cumpleaños, sin efectos, paridad con el registro transaccional, rechazo sin personal activo; `src/test/elegibilidadAsistenteV4.test.ts`.
