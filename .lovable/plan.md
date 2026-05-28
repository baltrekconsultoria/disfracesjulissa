## Objetivo

Para contratos con `contrato_generado_at != null` (ej. **N° 000174**), permitir abrir el **mismo wizard de "Nuevo contrato"** en modo edición para corregir datos del cliente, fechas, montos, garantía, actividad, detalles y notas, y **reimprimir** el PDF actualizado.

Hoy el detalle solo muestra "Reimprimir contrato"; falta la acción de editar. Aplica tanto a contratos directos como a los que pasaron por traslado.

## Cambios

### 1. `src/hooks/useAlquileres.ts`
- Reutilizar `useGenerarContrato` (ya actualiza todos los campos editables + cliente). En modo edición de un contrato ya sellado **no** debe re-sellar el timestamp si ya existe: ajustar la mutación para preservar `contrato_generado_at` cuando ya está seteado (solo lo asigna si era `null`).

### 2. `src/components/alquileres/AlquilerWizard.tsx`
- Aceptar el alquiler también cuando `contrato_generado_at != null` (ya lo acepta vía prop `alquiler`).
- Ajustar el título y el copy del banner según el caso:
  - Sin sellar → "Generar contrato definitivo — N° X" + "Revisa y ajusta antes de sellar".
  - Ya sellado → "Editar contrato — N° X" + "Edita los datos del contrato y reimprime el PDF actualizado".
- Texto del botón final: "Generar e imprimir contrato" vs **"Guardar y reimprimir contrato"**.
- Al confirmar en modo edición, llama `useGenerarContrato` (que ahora preserva el timestamp original) y luego `generarContratoPDFFromAlquiler(updated)`.

### 3. `src/components/alquileres/AlquilerDetailDialog.tsx`
- En el modo `contrato` (ya generado), mostrar **dos botones**:
  - **"Editar contrato"** (primario) → dispara `onFinalizar(alquiler)` para reabrir el wizard.
  - **"Reimprimir contrato"** (outline) → comportamiento actual.
- Actualizar el texto inferior: "Contrato definitivo generado. Puedes editar los datos o reimprimir una copia."

### 4. `src/pages/Alquileres.tsx`
- Sin cambios estructurales; el estado `finalizarAlquiler` y el `<AlquilerWizard alquiler={...}>` ya manejan la reapertura. Solo se asegura que `onFinalizar` se ejecute desde el detalle tanto en estado "pendiente" como en "contrato".

## Resultado para el usuario

- Al abrir el contrato **000174** desde la lista, en el detalle aparece el botón **"Editar contrato"** además de "Reimprimir contrato".
- Al hacer clic se abre el **mismo wizard de Nuevo contrato** con todos los campos prellenados (cliente, fechas, montos, garantía, actividad, detalles, notas). El disfraz queda bloqueado.
- Al confirmar, se actualiza el registro (sin alterar la fecha original de generación del contrato) y se descarga el PDF con los datos corregidos — útil para corregir delante del cliente.
