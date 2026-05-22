## Problema

El campo **Orden** ya no debería existir en Catálogos: el sistema debe ordenar automáticamente y reflejar los cambios al instante en todas las listas desplegables del aplicativo.

## Cambios

### 1. Ordenamiento automático en `useTaxonomias.ts`

Eliminar el `.order("orden")` del query y aplicar **sort en cliente** según el tipo:

- **`talla` + parent `adulto`** → orden fijo `XS, S, M, L, XL, XXL, XXXL`; cualquier otro al final alfabético.
- **`talla` + parent `niño`** → orden numérico natural (`2, 4, 6, 8, 10, 12, 14, 16…`); no numéricos al final.
- **Resto de tipos** (`tipo_disfraz`, `categoria_*`, `subcategoria_*`, `temporada`, `pieza`, `tipo_lavado`) → alfabético con `localeCompare("es", { numeric: true, sensitivity: "base" })`.

Como `useTaxonomiaValues` usa el mismo hook, **todos los dropdowns** (DisfrazForm, PiezasBuilder, InventoryList, filtros, etc.) heredan el orden correcto sin tocarlos.

### 2. Refresco inmediato tras agregar/editar/eliminar

- Bajar `staleTime` de `5 min` → `0` en `useTaxonomias` para que cualquier consumidor montado reciba datos frescos al invalidar.
- En las mutations (`useCreateTaxonomia`, `useUpdateTaxonomia`, `useToggleTaxonomia`, `useDeleteTaxonomia`) pasar `refetchType: "active"` al `invalidateQueries` para forzar refetch inmediato en formularios abiertos.

### 3. Quitar el campo Orden del UI

- `TaxonomiaFormDialog.tsx`: eliminar el input "Orden".
- `TaxonomiaTable.tsx`: eliminar la columna "Orden".
- La columna `orden` se mantiene en la base de datos (sin pérdida de datos) pero deja de editarse y ya no se usa para ordenar.

## Lo que NO cambia

- Schema de `taxonomias`, RLS, triggers, RPCs de borrado seguro.
- Componentes consumidores (DisfrazForm, PiezasBuilder, InventoryList, etc.) — reciben los valores ya ordenados desde el hook.

## Archivos a modificar

- `src/hooks/useTaxonomias.ts`
- `src/components/catalogos/TaxonomiaTable.tsx`
- `src/components/catalogos/TaxonomiaFormDialog.tsx`
