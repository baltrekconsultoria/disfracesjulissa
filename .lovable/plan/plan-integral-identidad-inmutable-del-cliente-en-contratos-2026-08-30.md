# Plan integral: identidad inmutable del cliente en contratos

## Diagnóstico confirmado

El incidente es **principalmente una falla estructural del sistema**, agravada por una práctica operativa incorrecta:

- Cada alquiler guarda únicamente `cliente_id`; el nombre y documento mostrados se consultan en vivo desde la ficha mutable de `clientes`.
- Editar esa ficha cambia retroactivamente lo que muestran la lista, el detalle y una reimpresión del contrato.
- El flujo actual permite editar la ficha compartida desde el propio proceso de alquiler, sin advertir claramente el alcance global.
- Solo existe **una ficha compartida que presenta este patrón**, actualmente denominada `ESTEBAN PEREDA`: fue renombrada al menos cinco veces y está vinculada a **247 contratos**.
- Hay PDFs ACEPTADO registrados para 4 de esos contratos; los otros 243 requieren reconstrucción desde auditoría y, cuando no exista evidencia suficiente, revisión humana.

La solución no puede depender únicamente de que el usuario “tenga cuidado”. El sistema debe preservar técnicamente la identidad que se registró y firmó en cada contrato.

## Resultado esperado

1. Todo contrato nuevo conservará de forma permanente los datos con los que fue generado y firmado.
2. Editar una ficha de cliente solo afectará contratos futuros, nunca contratos históricos.
3. Lista, detalle, firma, reimpresión y envíos externos usarán la misma identidad histórica del contrato.
4. Los 247 contratos afectados se recuperarán automáticamente cuando exista evidencia verificable; los casos sin evidencia suficiente quedarán identificados para revisión, sin inventar nombres.
5. Las correcciones excepcionales posteriores a la firma serán controladas, justificadas y auditables.

## Fase 1 — Respaldo lógico y diagnóstico de recuperación

- Generar un inventario previo de los 247 contratos afectados: número, fechas, estado, hitos de firma, identidad mostrada actualmente y evidencia histórica disponible.
- Construir una simulación del backfill, sin modificar datos, usando en este orden:
  1. PDF ACEPTADO original almacenado, cuando exista y pueda extraerse con certeza.
  2. Estado de la ficha registrado en `audit_log` vigente en el instante de creación/firma del contrato.
  3. Primer estado histórico conocido cuando permita deducir inequívocamente el valor anterior.
  4. Sin evidencia suficiente: marcar `REQUIERE_REVISIÓN`; no copiar automáticamente el nombre actual ni adivinarlo.
- Agrupar por `numero_contrato` para que contratos con varios disfraces reciban una sola identidad coherente.
- Producir un reporte de conciliación: recuperados con confianza alta, recuperados con confianza media y pendientes de revisión.

## Fase 2 — Fuente de verdad inmutable del contrato

Crear una entidad de cabecera `contratos`, una fila por `numero_contrato`, para evitar duplicar datos legales entre las distintas filas de `alquileres` que pertenecen al mismo contrato.

La cabecera conservará:

- Referencia a la ficha maestra del cliente.
- Nombre, documento, teléfono y dirección usados en el contrato.
- Estado y fecha del consentimiento aplicable al momento de la firma.
- Fecha y usuario que sellaron el snapshot.
- Origen y nivel de confianza del backfill histórico.
- Metadatos de una eventual corrección legal posterior.

Las filas de `alquileres` continuarán representando cada disfraz, pero referenciarán la misma cabecera contractual.

## Fase 3 — Garantías en la base de datos

- Crear la cabecera y relación con `alquileres` mediante migraciones controladas, con permisos y políticas consistentes con los permisos actuales de alquileres.
- Poblar la identidad contractual desde la ficha seleccionada **en el backend**, no aceptarla ciegamente desde el navegador.
- Sellar el snapshot al generar/finalizar ACEPTADO (`contrato_generado_at`), manteniendo editables únicamente los campos operativos que sí deben evolucionar: devolución, estado, traslado, notas, cancelación, etc.
- Impedir modificaciones silenciosas de identidad y cambio de `cliente_id` después del sellado.
- Garantizar que todas las filas de un mismo `numero_contrato` apunten a la misma identidad contractual.
- Crear una operación administrativa de “corrección legal” solo para casos excepcionales, con motivo obligatorio, usuario, fecha, valores anteriores/nuevos y trazabilidad explícita. No reutilizar la edición común de clientes para esto.

## Fase 4 — Backfill histórico controlado

- Crear primero estructura y reporte; ejecutar el backfill en una operación separada y reversible.
- Recuperar la identidad vigente en la fecha del contrato a partir de `audit_log`, respetando la secuencia temporal verificada de la ficha compartida.
- Priorizar los 4 PDFs originales como evidencia adicional y validar que coincidan con la reconstrucción temporal.
- No sobrescribir casos ambiguos. Dejarlos en una bandeja de revisión con la evidencia disponible.
- Validar antes de sellar:
  - 247 contratos contabilizados, sin pérdidas ni duplicados.
  - Ningún contrato multi-ítem con identidades divergentes.
  - Conteos por nombre antes/después explicados.
  - Contratos 000398 y 000399 verificados individualmente contra su evidencia.
- Sellar los snapshots solo después de aprobar el reporte de conciliación.

## Fase 5 — Cambios en el aplicativo

Actualizar todos los puntos para que la identidad histórica proceda de la cabecera del contrato:

- Listado y búsqueda del módulo Alquileres.
- Detalle del alquiler y continuidad ACEPTADO → RECIBÍ.
- Resumen y diálogo de firma.
- Generación y reimpresión del PDF.
- Preparación del PDF enviado a Kommo y reintentos.
- Cualquier consulta auxiliar que hoy use `clientes(nombre, dni, ...)` para representar un contrato pasado.

La ficha maestra seguirá disponible como “datos actuales del cliente”, pero nunca sustituirá silenciosamente los “datos registrados en este contrato”.

## Fase 6 — Flujo seguro para el usuario

### Lo que hará el sistema

- Al elegir un cliente, mostrará documento y nombre para confirmación antes de firmar.
- Si la persona no es la misma, el operador deberá usar **Crear nuevo cliente**, no renombrar una ficha existente.
- Si se edita una ficha que ya tiene contratos, se advertirá: “Este cambio actualiza la ficha para operaciones futuras; no modifica contratos firmados”.
- Se bloqueará el uso de fichas genéricas o reutilizadas como `CLIENTE MOSTRADOR` para generar un contrato definitivo; antes de firmar deberá seleccionarse o crearse la persona real.
- Documento duplicado: orientar a seleccionar la ficha existente de esa misma persona, no crear otra.
- Persona distinta aunque comparta teléfono o dirección: crear una ficha distinta.

### Procedimiento operativo que debe seguir el usuario

1. Buscar primero por DNI/CE/RUC.
2. Si el documento y la persona coinciden, seleccionar la ficha existente y actualizar solo sus datos actuales si hace falta.
3. Si es otra persona, crear una nueva ficha; nunca reemplazar nombre/documento de una ficha ajena o genérica.
4. Revisar nombre y documento en el resumen antes de ACEPTADO.
5. Después de firmar, usar “corrección legal” solo con autorización y motivo; no editar la ficha para alterar el contrato.

Con las garantías técnicas anteriores, un error operativo ya no podrá cambiar contratos históricos.

## Fase 7 — Pruebas y aceptación

- Crear dos contratos para clientes distintos y editar después una de las fichas: el contrato anterior debe conservar su identidad en lista, detalle y PDF.
- Probar contrato multi-disfraz: una sola identidad en todas sus filas.
- Probar ACEPTADO, RECIBÍ, reimpresión y reintento externo sin cambios de nombre.
- Verificar que editar teléfono/dirección de la ficha solo afecte contratos futuros.
- Verificar que el cambio de identidad post-firma sea rechazado fuera de la corrección legal.
- Comparar una muestra de contratos recuperados contra PDFs/auditoría, incluyendo 000398 y 000399.
- Ejecutar pruebas automatizadas, validación de tipos, compilación y revisión visual desktop/móvil.
- Publicar únicamente después de aprobar el reporte del backfill y conservar un plan de reversión.

## Criterio de cierre

El incidente se considera resuelto cuando:

- El 100% de contratos tiene una identidad contractual persistida o una marca explícita de revisión pendiente.
- Ningún contrato firmado depende del nombre actual en `clientes` para mostrarse, imprimirse o enviarse.
- No es posible cambiar retroactivamente la identidad contractual mediante la edición normal del cliente.
- Los 247 contratos afectados están conciliados, con nivel de confianza documentado y sin afirmar recuperaciones que la evidencia no permita garantizar.
