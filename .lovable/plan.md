# Cambios en el módulo de Alquileres

## 1. Quitar asteriscos de los campos de Garantía (Paso 3 del wizard)

Archivo: `src/components/alquileres/AlquilerWizard.tsx`

- Cambiar la etiqueta `"Garantía — Tipo * (puede marcar varios)"` por `"Garantía — Tipo (puede marcar varios)"`.
- Cambiar la etiqueta `"Garantía — Monto (S/) *"` por `"Garantía — Monto (S/)"`.

No se toca la validación ni la lógica `canNext`/`canConfirm`; sólo se retira el asterisco visual, como pidió el usuario.

## 2. Búsqueda por QR en el filtro de la lista de Alquileres

Archivo: `src/pages/Alquileres.tsx`

- Reemplazar el `Input` de búsqueda por el patrón ya usado en Recepción: detectar si lo que entra es un QR (UUID de disfraz) usando `extractDisfrazIdFromScan` de `@/hooks/useScannerInput` al recibir Enter/Tab.
- Si se detecta un UUID de disfraz:
  - Consultar `disfraces` por ese `id` para obtener su `sku`.
  - Setear `search` con ese SKU (que ya filtra contratos por SKU en la lista actual).
  - Mostrar `toast.success` con el SKU encontrado, o `toast.error` si no existe / está inactivo.
- Si no es QR, se mantiene el comportamiento actual de filtrado por texto (N° contrato, SKU, cliente, DNI).
- Actualizar el placeholder a `"N° contrato, SKU, cliente, DNI o escanear QR…"`.

## 3. Escaneo de QR en Paso 1 del nuevo contrato (selección de disfraz)

Archivo: `src/components/alquileres/DisfrazPicker.tsx`

- Integrar `extractDisfrazIdFromScan` en el `Input` de búsqueda:
  - En `onKeyDown` con Enter/Tab, si el valor actual es un QR válido, buscar el disfraz por `id` en Supabase, calcular `almacen`/`requiere_traslado` igual que en la lista actual y llamar `onSelect(...)` automáticamente (avanza el wizard al Paso 2).
  - Validar que el disfraz esté `activo` y en estado alquilable (`disponible`/`nuevo`); de lo contrario, `toast.error` y no seleccionar.
  - Si el QR no resuelve a ningún disfraz, mostrar `toast.error("Disfraz no encontrado")`.
- Si el valor no es QR, conserva el comportamiento actual (búsqueda incremental por SKU/nombre).
- Actualizar placeholder a `"Buscar por SKU, nombre o escanear QR…"`.

## Criterios de aceptación

- Paso 3 del wizard: las dos etiquetas de Garantía ya no muestran `*` (los demás campos requeridos sí los conservan).
- Página `/alquileres`: al escanear el QR de un disfraz en el campo de filtros, la tabla se filtra mostrando los contratos de ese SKU.
- Paso 1 del wizard: al escanear el QR de un disfraz alquilable, se selecciona automáticamente y avanza al Paso 2; si no es alquilable o no existe, se muestra un error claro.
