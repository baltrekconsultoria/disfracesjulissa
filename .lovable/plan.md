# Plan: cerrar la inconsistencia de firma RECIBÍ (contrato 000323)

## Qué muestran los datos reales

Historial verificado del contrato **000323** (disfraz DJ-000096 — BOB ESPONJA):

- 09/07/2026: se crea el contrato y el alquiler queda **activo** (firma ACEPTADO registrada).
- 10/08/2026: se registra la **devolución**; el alquiler pasa a **devuelto**.
- 20/08/2026: se vuelve a generar el PDF del contrato (se actualiza la fecha de contrato generado), pero el estado sigue siendo **devuelto**.
- Hoy: el disfraz aparece **Disponible** en Inventario.

Conclusión: Inventario está correcto. El disfraz volvió y está libre para alquilarse. Lo que está mal es que la pantalla de Alquileres siga ofreciendo "Pendiente RECIBÍ" y permita abrir el formulario de firma para un contrato ya cerrado; por eso al confirmar aparece el error "No hay disfraces elegibles".

La regla de negocio correcta: la firma RECIBÍ sólo aplica a contratos **activos o reservados** sin firma previa. Un contrato devuelto ya no puede recibir esa firma; si el cliente se lleva otra vez el disfraz, corresponde un **contrato nuevo**.

## Cambios propuestos

1. **No ofrecer RECIBÍ en contratos cerrados**
   - El badge "Pendiente RECIBÍ" y el botón "Entregar y firmar RECIBÍ" desaparecen cuando el contrato no está activo ni reservado; en su lugar se muestra el estado real (Devuelto).
   - Regenerar el PDF de un contrato cerrado deja de reactivar el pendiente de firma.

2. **Validar antes de abrir el formulario**
   - Al pulsar "Entregar y firmar RECIBÍ" se consulta el estado vigente de todos los disfraces del contrato.
   - Si no hay ninguno entregable, no se abre el formulario: se avisa con un mensaje claro y se refresca el listado para que el pendiente desaparezca al instante.

3. **Segunda barrera dentro del diálogo**
   - Mientras se verifica, se muestra sólo un estado de carga (sin garantía ni lienzo de firma).
   - Si el resultado es cero entregables, el formulario se reemplaza por un aviso informativo con una única acción para cerrar.
   - Se mantiene la validación al guardar como defensa final ante cambios simultáneos de otro usuario.

4. **Saneamiento del caso puntual**
   - Revisar si existen otros contratos cerrados que quedaron marcados como pendientes de RECIBÍ tras regenerar su PDF, y confirmar que dejan de mostrarse como pendientes con el nuevo criterio.

5. **Pruebas y publicación**
   - Casos: devuelto sin firma (000323) no abre formulario; activo/reservado sí; contrato con varios disfraces firma sólo los entregables; contrato que cambia de estado con el diálogo abierto se bloquea sin guardar.
   - Ejecutar pruebas, typecheck y build, verificar en la pantalla de Alquileres y publicar para que el cambio llegue al entorno que estás usando.

## Alcance

Sólo el flujo de firma RECIBÍ en Alquileres. No se tocan devoluciones, estados de inventario, cancelaciones, traslados, pagos, clientes ni Kommo.
