

## Plan: Eliminar campo "Estado" duplicado en Paso 1

### Problema
El campo "Estado" (estado de alquiler) aparece tanto en el Paso 1 (Identificación) como en el Paso 4 (Condición). Es redundante y confuso. Debe existir solo en el Paso 4.

### Cambios

**`src/components/inventory/DisfrazForm.tsx`**

1. **Eliminar el Select de "Estado" en el paso de Identificación** (líneas 367-373): Quitar el bloque `<div><Label>Estado</Label><Select ...></div>` del grid de la sección de identificación.

2. **Ajustar el grid**: El campo "Precio de Alquiler" quedará solo en su fila. Cambiar `grid-cols-2` a un solo campo de ancho completo, o dejarlo en `grid-cols-2` ocupando solo la primera columna (sin cambio visual necesario, simplemente queda el precio solo).

No hay otros archivos afectados — el estado de alquiler sigue manejándose correctamente en el Paso 4 y en el payload de submit.

