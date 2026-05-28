## Objetivo

Cuando un alquiler que requiere traslado ya tiene el inventario recibido y está **"Pendiente de generar contrato"**, abrir un flujo de edición/revisión **idéntico al wizard de "Nuevo contrato"** (mismos pasos, mismos campos, misma UX) para poder ajustar cualquier dato antes de sellar el contrato e imprimir el PDF.

Solo aplica a alquileres con `requiere_traslado = true` y `contrato_generado_at IS NULL` (los directos siguen sellándose automáticamente al crearse).

## Cambios

### 1. `src/components/alquileres/AlquilerWizard.tsx` (refactor a modo dual)

Agregar soporte para **modo "finalizar"** además del modo "crear":

- Nueva prop opcional `alquiler?: Alquiler` — cuando se pasa, el wizard entra en modo edición/finalización.
- Al abrir con `alquiler`:
  - Precargar `disfraz` desde `alquiler.disfraces` + `alquiler.disfraz_id` (bloqueado, no editable: ya está reservado y trasladado).
  - Precargar `cliente` desde `alquiler.clientes` + `alquiler.cliente_id` (editable: permite cambiar datos del cliente).
  - Precargar `form` con todos los campos del alquiler (fechas, montos, garantía, actividad, detalles, notas).
  - Saltar directamente al **Paso 2** (Cliente) — el Paso 1 (disfraz) queda en modo solo lectura/resumen ya que el ítem ya fue trasladado.
  - Ocultar la sección de "traslado" del Paso 1 (ya no aplica, ya llegó).
- Al confirmar en el último paso:
  - Si es modo crear → `useCreateAlquiler` (comportamiento actual).
  - Si es modo finalizar → `useGenerarContrato` con todos los campos editados + actualización del cliente, luego `generarContratoPDFFromAlquiler(updated)`.
- Cambiar título del diálogo según modo: "Nuevo contrato" vs `"Generar contrato definitivo — N° {numero_contrato}"`.
- Botón final: "Generar contrato" vs "Generar e imprimir contrato".

### 2. `src/pages/Alquileres.tsx`

- Reemplazar el uso de `GenerarContratoDialog` por `AlquilerWizard` pasándole la prop `alquiler` cuando se hace clic en "Generar contrato" desde el detalle o desde la fila pendiente.
- Estado nuevo: `finalizarAlquiler: Alquiler | null` que controla la apertura del wizard en modo finalización.

### 3. `src/components/alquileres/AlquilerDetailDialog.tsx`

- El botón "Generar contrato" en lugar de abrir `GenerarContratoDialog` dispara un callback `onFinalizar(alquiler)` al padre, que abre el wizard en modo finalización.

### 4. `src/components/alquileres/GenerarContratoDialog.tsx`

- Eliminar (ya no se usa). La lógica equivalente vive ahora dentro del wizard.

### 5. Hook `useGenerarContrato` (sin cambios funcionales)

- Sigue siendo el mutation usado en modo finalización; ya acepta todos los campos necesarios (cliente, fechas, montos, garantía, actividad, detalles, notas).

## Resultado para el usuario

- En la lista de Alquileres, los contratos con badge **"Pendiente de generar contrato"** al hacer clic en "Generar contrato" abren la **misma interfaz de wizard** que un nuevo alquiler, con todos los datos prellenados.
- El usuario puede recorrer los pasos, ajustar cliente, fechas, montos, garantía, actividad y detalles.
- Al confirmar en el último paso, se sella `contrato_generado_at`, se actualizan los datos y se descarga el PDF definitivo.
- Los alquileres directos (sin traslado) siguen comportándose como hoy: contrato sellado e impreso al momento de creación.
