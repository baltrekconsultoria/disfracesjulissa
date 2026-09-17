# Entrega inmediata: una sola ventana con TODO (firma + recibí)

## Qué se comprobó

- Hoy el caso "se lo lleva ahora" usa **dos ventanas encadenadas**: primero "Firma del cliente" (datos, corregir datos, firma ACEPTADO, casilla de términos) y después "Entrega / RECIBÍ" (quién recoge, garantía, saldo pendiente, firma RECIBÍ).
- En el paso 4 la opción preseleccionada es **"Lo recogerá después"**, por eso el contrato 000459 se generó sin abrir la entrega y quedó pendiente.
- La ventana de entrega ya contiene todos los campos necesarios; ninguno se va a quitar.

## Qué se va a hacer

1. **"El cliente se lo lleva ahora" queda preseleccionado** en el paso 4 de un contrato nuevo. La otra opción sigue disponible con un clic.
2. **Una sola ventana "Contrato y entrega"** cuando el cliente se lo lleva ahora, que reúne, sin perder nada, todo lo de las dos ventanas actuales:
   - Datos del cliente y disfraz, con el botón "Corregir datos".
   - Quién recoge: el titular u otra persona (nombre, tipo y número de documento, relación).
   - Garantía: los mismos tipos, número de documento y monto en efectivo, con sus validaciones.
   - Estado de pago: total, pagado, saldo y el botón para cobrar antes de entregar.
   - Casilla "El cliente acepta los términos y condiciones" con su enlace.
   - **Dos firmas en la misma ventana**: firma del contrato (ACEPTADO) y firma de recepción (RECIBÍ), cada una con su recuadro y su botón de borrar.
3. **Un solo botón de confirmación** ("Generar contrato y registrar entrega") que ejecuta en orden: crear el contrato con la firma ACEPTADO y, acto seguido, registrar la entrega con la firma RECIBÍ. Si la segunda parte fallara, el contrato queda creado y se avisa en rojo con el botón "Entregar" para completarla (no se pierde nada).
4. **Nada cambia para el caso "lo recogerá después"**: sigue el flujo actual con sus dos ventanas separadas y los mismos campos.
5. **El avance se sigue guardando** (borrador) mientras se completa la ventana, salvo las firmas, que nunca se almacenan.

## Detalles técnicos

- Nuevo componente `src/components/alquileres/EntregaInmediataDialog.tsx` que compone las secciones ya existentes; se extraen a piezas reutilizables los bloques de `EntregaRecibiDialog.tsx` (quién recoge, garantía, pagos) y de `FirmaClienteDialog.tsx` (cabecera con corregir datos, pad de firma, términos) para **no duplicar reglas ni validaciones**.
- `AlquilerWizard.tsx`: cuando `entregaAhora` es verdadero, el botón del paso 4 abre esta ventana en lugar de `FirmaClienteDialog`; al confirmar llama a `useCreateAlquilerGrupo` (con `firma_cliente`) y luego a `useFirmarRecibi` con los mismos datos que hoy envía `EntregaRecibiDialog`, incluida la confirmación de traslado pendiente si aplica.
- `entregaAhora` pasa a iniciarse en `true` en contratos nuevos; los borradores que ya guardaron una elección explícita la conservan (`useAlquilerDraft.ts`).
- Sin cambios en la base de datos, en las reglas de `useAlquileres.ts`/`recibi.ts`, ni en los PDFs; se mantienen el aviso rojo de pendientes y el botón "Entregar" del listado.
- Validación: suite completa de pruebas, casos nuevos para el flujo combinado (ambas firmas requeridas, fallo de la segunda etapa, traslado pendiente), tipos y compilación, más prueba real en la vista previa si hay sesión disponible.
