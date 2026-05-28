## Objetivo

En el wizard "Nuevo contrato de alquiler" (paso 1, `DisfrazPicker`):
1. La búsqueda debe devolver disfraces en **cualquier estado** (no solo `disponible`/`nuevo`), mostrando el estado actual con su badge para que el usuario sepa la situación sin ir a Inventario.
2. Al elegir el disfraz se debe **prellenar el campo "Total (S/)"** con el `precio_alquiler` registrado en Inventario.

## Cambios

### 1. `src/components/alquileres/DisfrazPicker.tsx`

- Quitar el filtro `.in("estado_alquiler", ["disponible","nuevo"])` para que el query traiga todos los estados (manteniendo `activo = true` y el límite/búsqueda actuales).
- Agregar `precio_alquiler` al `select`.
- Mostrar el estado real con `EstadoBadge` (mapeo de colores existente).
- Si el estado **no** es `disponible` ni `nuevo`: la tarjeta se renderiza deshabilitada (no clickeable, opacidad reducida) con leyenda "No se puede alquilar — estado actual: X". Así el usuario ve el estado sin poder generar contrato sobre un disfraz no disponible.
- Si hay `precio_alquiler`, mostrarlo en la tarjeta (ej. `S/ 120.00`) y pasarlo al `onSelect`.

Actualizar la interfaz `onSelect` para incluir `precio_alquiler: number | null`.

### 2. `src/components/alquileres/AlquilerWizard.tsx`

- Extender el tipo local `DisfrazSel` con `precio_alquiler: number | null`.
- En el handler de selección del paso 1, al setear el disfraz, prellenar `form.total` con `precio_alquiler` (convertido a string) **solo si el usuario aún no escribió un total**.
- En modo finalize (precarga desde `alquiler`): si `alquiler.total` está vacío, caer en `alquiler.disfraces?.precio_alquiler`. Para esto incluir `precio_alquiler` en el `select` del disfraz embebido en `useAlquileres` (paso 3).

### 3. `src/hooks/useAlquileres.ts`

- En el `select` de `disfraces(...)` dentro de `useAlquileres` / `useAlquiler`, agregar `precio_alquiler` para que esté disponible en el wizard de finalización y en el detalle.

## Notas

- El usuario sigue editando el "Total" libremente; el prellenado es solo una sugerencia.
- No se cambia ninguna regla de negocio del trigger ni del estado del disfraz; solo UI + lectura de datos.
- La validación del backend (`fn_validate_alquiler_disponible`) ya bloquea inserts contra disfraces no disponibles, así que el bloqueo en UI es coherente.

## Archivos a tocar

- `src/components/alquileres/DisfrazPicker.tsx`
- `src/components/alquileres/AlquilerWizard.tsx`
- `src/hooks/useAlquileres.ts`
