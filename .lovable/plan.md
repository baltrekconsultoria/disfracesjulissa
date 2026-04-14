

## Agregar estado "Canje" en todos los lugares correspondientes

### 1. Migración SQL
Agregar el valor `'canje'` al enum `disfraz_estado_alquiler` en la base de datos.

### 2. `src/hooks/useDisfraces.ts`
- Agregar `"canje"` al tipo `DisfrazEstadoAlquiler`
- Agregar `{ value: "canje", label: "Canje" }` al array `ESTADOS_ALQUILER`

### 3. `src/components/inventory/EstadoBadge.tsx`
- Agregar estilo visual para `canje` en `ALQUILER_STYLES` (color violeta para diferenciarlo)
- Agregar label `"Canje"` en `ALQUILER_LABELS`

### 4. Verificar otros archivos que usen el tipo o el array
- Filtros del inventario (`InventoryList.tsx`)
- Paso 4 del asistente de registro/edición (`DisfrazForm.tsx`)
- Cualquier otro componente que muestre o filtre por `estado_alquiler`

Ya que el tipo y el array `ESTADOS_ALQUILER` están centralizados en `useDisfraces.ts`, todos los selects y filtros que los consumen se actualizan automáticamente. Solo se necesita agregar el estilo visual en `EstadoBadge.tsx` y la migración en base de datos.

### Archivos a modificar
- 1 migración SQL
- `src/hooks/useDisfraces.ts` (tipo + array)
- `src/components/inventory/EstadoBadge.tsx` (estilos + labels)

