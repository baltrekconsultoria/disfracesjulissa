# Plan: cerrar la inconsistencia de firma RECIBÍ

## Diagnóstico confirmado

- El contrato **000323** tiene un solo disfraz (**DJ-000096 — BOB ESPONJA**), está en estado **devuelto**, no tiene firma RECIBÍ registrada y no requiere traslado.
- Por la regla vigente, sólo contratos/disfraces en estado `activo` o `reservado`, sin firma previa, son elegibles. Por tanto, este contrato tiene **0 entregables** y no corresponde firmarlo.
- La validación final sí protege los datos: por eso al confirmar aparece “No hay disfraces elegibles…”. La inconsistencia está en la interfaz: una apertura ya iniciada u obsoleta todavía puede dejar visible el formulario completo antes de que la consulta agrupada confirme que hay cero elegibles.
- El código actual ya contiene el modo visual `cerrado_sin_recibi`; el ajuste será acotado al acceso y presentación del diálogo RECIBÍ.

## Cambios propuestos

1. **Validar antes de abrir**
   - Al pulsar “Entregar y firmar RECIBÍ”, consultar los registros actuales del número de contrato.
   - Abrir el diálogo únicamente si existe al menos un disfraz elegible con la misma regla centralizada usada al guardar.
   - Si el contrato ya está cerrado, firmado o no tiene entregables, mantener el detalle abierto, actualizar sus datos y mostrar un aviso claro sin presentar el formulario de firma.

2. **Cerrar la segunda barrera dentro del diálogo**
   - Mientras se valida el contrato, mostrar sólo un estado de carga; no presentar garantía ni lienzo de firma.
   - Si el resultado es cero elegibles, sustituir todo el formulario por un estado informativo con una única acción para cerrar.
   - Mantener deshabilitada la confirmación y conservar la validación de la mutación como defensa final ante cambios concurrentes.

3. **Evitar datos obsoletos**
   - Al abrir o confirmar, usar la consulta actual del contrato completo y no depender únicamente de la fila seleccionada en la tabla.
   - Tras detectar un estado cerrado, invalidar/refrescar las consultas del listado y detalle para que desaparezca inmediatamente “Pendiente RECIBÍ”.

4. **Pruebas de regresión**
   - Caso 000323 equivalente: `devuelto` + sin firma → no abre formulario.
   - `activo`/`reservado` + sin firma → abre y permite firmar.
   - Contrato múltiple con mezcla de estados → una firma cubre sólo los elegibles.
   - Contrato ya firmado o que cambia de estado mientras el diálogo está abierto → bloquea sin enviar actualización.
   - Ejecutar tests relacionados, typecheck y validar el build y el flujo visual en `/alquileres`.

## Alcance

Sólo se ajustará el flujo de apertura y las defensas visuales de **RECIBÍ**. No se modificarán estados de negocio, devoluciones, cancelaciones, traslados, pagos, clientes ni Kommo.
