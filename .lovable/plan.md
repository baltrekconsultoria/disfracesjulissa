## Objetivo
Unificar la ventana "Alta de Disfraz" para que **Vestuario** y **Muñeco** muestren exactamente la misma estructura de campos (Disfraz / Categoría / Subcategorías), dejando las listas de Muñeco vacías por ahora — se poblarán más adelante sin tocar la UI.

## Cambios

### 1. `src/hooks/useDisfraces.ts`
Agregar dos constantes nuevas (vacías por ahora, listas para llenarse después):
```ts
export const CATEGORIAS_MUNECO: string[] = [];
export const SUBCATEGORIAS_MUNECO: string[] = [];
```
No se elimina `SUBCATEGORIAS` (legacy) para no romper datos existentes ni filtros antiguos.

### 2. `src/components/inventory/DisfrazForm.tsx` — paso "Identificación"
Reemplazar el bloque condicional `vestuario ? grid-3 : grid-2` por **un solo layout grid de 3 columnas** que se muestra siempre, con la misma estructura visual:

| Disfraz * | Categoría | Subcategorías |
|---|---|---|
| Select (Vestuario / Muñeco) | Select dinámico según tipo | MultiSelect dinámico según tipo |

- Si `categoria === "vestuario"` → Categoría usa `CATEGORIAS_VESTUARIO`, Subcategorías usa `SUBCATEGORIAS_VESTUARIO`.
- Si `categoria === "muñeco"` → Categoría usa `CATEGORIAS_MUNECO` (vacía), Subcategorías usa `SUBCATEGORIAS_MUNECO` (vacía). Los selects mostrarán "Seleccionar..." y un mensaje "Sin opciones disponibles" hasta que se actualicen las listas.
- Ambos tipos guardan en los **mismos campos** del payload: `categoria_vestuario` y `subcategorias[]`. Renombramos solo conceptualmente — la columna sigue llamándose igual en BD para no migrar datos.

### 3. Persistencia (sin migración)
- Para Muñeco usaremos las mismas columnas `categoria_vestuario` y `subcategorias[]`. Esto evita migración de BD y mantiene un único modelo de datos.
- Se elimina la rama legacy que escribía `subcategoria` (singular) para Muñeco. El campo queda siempre `null` en altas nuevas; los registros antiguos no se tocan (siguen funcionando en lectura).

### 4. Filtros de Inventario (`InventoryList.tsx`)
El filtro multi-subcategoría ya existente seguirá funcionando para ambos tipos automáticamente, ya que ambos usan `subcategorias[]`.

## Lo que NO cambia
- Backend, RLS, triggers, índices únicos.
- Lógica de SKU, ciclo de vida, alquileres, recepción, mantenimiento.
- Paso de Piezas, Ubicación, Condición.
- Datos existentes (registros previos de Muñeco con `subcategoria` singular siguen visibles).

## Garantías
- Cambio puramente de UI en un solo paso del wizard.
- No se ejecuta migración SQL.
- Cuando se entreguen las listas reales de Muñeco, solo hay que llenar los dos arrays en `useDisfraces.ts` — cero cambios en componentes.
