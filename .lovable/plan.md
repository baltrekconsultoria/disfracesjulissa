

## Plan: Eliminar `estado_general` y unificar en `estado_alquiler` (7 estados) + Mejorar escaneo en Recepción

### Resumen
Actualmente cada disfraz tiene dos campos de estado (`estado_general` y `estado_alquiler`). Se eliminará `estado_general` y todo el sistema usará solo `estado_alquiler` con 7 valores: disponible, alquilado, reservado, devuelto, observado, perdido, vencido. Además, el escaneo QR en Recepción siempre mostrará la tarjeta informativa del disfraz primero, sin importar si tiene alquiler activo.

---

### 1. Migración de base de datos

- Eliminar triggers `trg_recompute_estado_disfraces` y `trg_recompute_estado_piezas`
- Eliminar funciones `compute_estado_general` y `trg_recompute_estado_disfraces` (function)  y `trg_recompute_estado_piezas` (function)
- Eliminar columna `estado_general` de tabla `disfraces`
- Eliminar enum `disfraz_estado_general`

### 2. Hooks — reemplazar `estado_general` por `estado_alquiler`

**`useDisfraces.ts`**:
- Eliminar tipo `DisfrazEstadoGeneral`, constante `ESTADOS_GENERALES`
- Quitar `estado_general` del tipo `Disfraz`, de `SortColumn`, del filtro `estadoGeneral` en `FetchParams`
- El estado "baja" se deriva de `activo === false`

**`useMovimientos.ts`**:
- Cambiar select de `disfraces(sku, nombre, estado_general)` → `disfraces(sku, nombre, estado_alquiler)`
- Cambiar `ESTADO_LABELS` de los 4 valores de estado_general a los 7 de estado_alquiler
- Actualizar tipo `Movimiento.disfraces`

**`useAlquileres.ts`**:
- Línea 120: Cambiar `update({ estado_general: "no_disponible" })` → `update({ estado_alquiler: "alquilado" })`

**`useLavanderia.ts`**:
- Línea 114: `update({ estado_general: "no_disponible" })` → eliminar (el estado_alquiler ya refleja que está en proceso)
- Línea 183: `update({ estado_general: "disponible" })` → `update({ estado_alquiler: "disponible" })`

**`useTaller.ts`**:
- Línea 123: `update({ estado_general: "no_disponible" })` → eliminar
- Línea 207: `update({ estado_general: "disponible" })` → `update({ estado_alquiler: "disponible" })`

**`useScannerInput.ts`**:
- Cambiar select de `estado_general` → `estado_alquiler`

**`useTrazabilidad.ts`**:
- `useResumenDisfraz`: cambiar `select("estado_general")` → `select("estado_alquiler")`
- `useBuscarDisfrazPorSku`: cambiar select a `estado_alquiler`

### 3. Componentes UI

**`EstadoBadge.tsx`**:
- Eliminar componente `EstadoBadge` (default export) y `EstadoInfoTooltip`
- `EstadoAlquilerBadge` pasa a ser el export default

**`DisfrazDetail.tsx`**:
- Quitar `EstadoBadge` y `EstadoInfoTooltip`, mantener solo `EstadoAlquilerBadge`

**`InventoryList.tsx`**:
- Limpiar imports de `EstadoBadge` y `EstadoInfoTooltip`

**`Movimientos.tsx`**:
- Cambiar `ESTADO_BADGE` y `ESTADO_LABELS` a los 7 estados de alquiler
- Cambiar referencia `m.disfraces?.estado_general` → `m.disfraces?.estado_alquiler`

**`Trazabilidad.tsx`**:
- Cambiar badge `d.estado_general` → `d.estado_alquiler` en el dropdown de búsqueda
- Cambiar resumen `estadoActual` a usar los labels de estado_alquiler

**`Recepcion.tsx`**:
- Cambiar `ESTADO_DISFRAZ_LABELS` a los 7 estados de alquiler
- Cambiar referencia `disfraz.estado_general` → `disfraz.estado_alquiler` en la tarjeta info

### 4. Recepción — escaneo siempre muestra tarjeta informativa

En `Recepcion.tsx`, modificar el bloque `onKeyDown` (líneas 151-187):

- Al escanear QR y encontrar disfraz con alquiler activo: **ya no auto-seleccionar**. En su lugar, guardar en `disfrazEscaneado` con el disfraz + alquiler activo
- La tarjeta informativa muestra: SKU, nombre, talla, estado_alquiler, y si tiene alquiler activo: datos del cliente + botón **"Registrar Devolución"**
- El botón llama a `handleSelectAlquiler` para proceder al formulario
- Si no tiene alquiler activo: muestra la tarjeta actual con último alquiler como referencia

Renombrar estado `disfrazSinAlquiler` → `disfrazEscaneado` con estructura: `{ disfraz, alquilerActivo: any | null, ultimoAlquiler: any | null }`

---

### Archivos a modificar
1. Migración SQL (drop triggers, functions, column, enum)
2. `src/hooks/useDisfraces.ts`
3. `src/hooks/useMovimientos.ts`
4. `src/hooks/useAlquileres.ts`
5. `src/hooks/useLavanderia.ts`
6. `src/hooks/useTaller.ts`
7. `src/hooks/useScannerInput.ts`
8. `src/hooks/useTrazabilidad.ts`
9. `src/components/inventory/EstadoBadge.tsx`
10. `src/components/inventory/DisfrazDetail.tsx`
11. `src/components/inventory/InventoryList.tsx`
12. `src/pages/Movimientos.tsx`
13. `src/pages/Trazabilidad.tsx`
14. `src/pages/Recepcion.tsx`

