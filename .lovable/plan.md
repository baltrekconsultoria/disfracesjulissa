

## Diagnóstico

La columna "Estado" en la tabla de inventario ya muestra `estado_alquiler` (manual), pero tiene dos problemas:
1. El ordenamiento de la columna apunta a `estado_general` (el auto-calculado) en vez de `estado_alquiler`
2. Para cambiar el estado, el usuario debe abrir el formulario de edición completo — no es ágil

El formulario de edición (paso 1) ya tiene el dropdown y el botón "Guardar rápido", pero se puede optimizar más.

## Plan

### 1. Cambio de estado inline desde la tabla (`InventoryList.tsx`)

Hacer el badge de estado **clickeable** en cada fila de la tabla. Al hacer click, se abre un **Popover** con la lista desplegable de los 7 estados. Al seleccionar uno, se guarda inmediatamente sin abrir ningún modal — un solo click para cambiar estado.

### 2. Corregir ordenamiento de columna

Cambiar el `SortableHeader` de la columna Estado para que ordene por `estado_alquiler` en vez de `estado_general`. Actualizar el tipo `SortColumn` en `useDisfraces.ts` para incluir `estado_alquiler`.

### 3. Actualizar query en `useDisfraces`

Asegurar que el campo `estado_alquiler` se incluya en el `sortBy` cuando se selecciona esa columna.

### Archivos a modificar
- `src/hooks/useDisfraces.ts` — agregar `estado_alquiler` al tipo `SortColumn`
- `src/components/inventory/InventoryList.tsx` — badge clickeable con Popover para cambio inline de estado, corregir sort column

