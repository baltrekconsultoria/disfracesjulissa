

## Diagnóstico

Actualmente `estado_general` es un campo **auto-calculado** por triggers (disponible, incompleto, no_disponible, baja) basado en las piezas. Los estados que solicitas (alquilado, devuelto, perdido, disponible, reservado, observado, vencido) representan un concepto diferente: el **estado operativo/de alquiler** del disfraz. Se necesita un nuevo campo editable manualmente.

## Plan

### 1. Nueva columna en base de datos

- Crear enum `disfraz_estado_alquiler` con valores: `disponible`, `alquilado`, `reservado`, `devuelto`, `observado`, `perdido`, `vencido`
- Agregar columna `estado_alquiler` a la tabla `disfraces` con default `disponible`
- Crear índice para filtrado

### 2. Modificar formulario de edición (`DisfrazForm.tsx`)

- En el paso 1 (Identificación), agregar junto al SKU un dropdown de "Estado" con los 7 valores
- Agregar botón **"Guardar"** en el paso 1 que guarda solo los campos del paso actual sin necesidad de recorrer los 4 pasos — permite cambios rápidos de estado o nombre sin pasar por ubicación, piezas y condición
- El botón "Siguiente" sigue existiendo para quien quiera editar todo

### 3. Actualizar hooks y tipos (`useDisfraces.ts`)

- Agregar tipo `DisfrazEstadoAlquiler` y constante `ESTADOS_ALQUILER`
- Incluir `estado_alquiler` en interfaces `Disfraz`, `DisfrazInsert` y `FormData`

### 4. Actualizar lista de inventario (`InventoryList.tsx`)

- Mostrar badge de `estado_alquiler` en la tabla (reemplazando o junto al `estado_general`)
- Agregar filtro por `estado_alquiler`

### 5. Actualizar detalle (`DisfrazDetail.tsx`)

- Mostrar el nuevo estado de alquiler prominentemente junto al SKU

### Archivos a modificar
- **Migración SQL** — nuevo enum + columna
- `src/hooks/useDisfraces.ts` — tipos y constantes
- `src/components/inventory/DisfrazForm.tsx` — dropdown estado + botón guardar rápido en paso 1
- `src/components/inventory/InventoryList.tsx` — badge y filtro
- `src/components/inventory/DisfrazDetail.tsx` — mostrar estado alquiler
- `src/components/inventory/EstadoBadge.tsx` — nuevo badge para estado alquiler

