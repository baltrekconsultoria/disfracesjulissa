## Objetivo

Permitir eliminar valores del módulo Catálogos **solo si nunca se usaron** en el aplicativo. Si el valor ya tiene datos asociados (disfraces, piezas, órdenes, etc.), bloquear el borrado y sugerir desactivarlo.

## Comportamiento

- Botón **🗑 Eliminar** junto al lápiz en cada fila de `TaxonomiaTable`.
- Al hacer clic → `AlertDialog` de confirmación.
- Antes de borrar, una función RPC cuenta cuántos registros usan ese valor en las tablas relevantes según el `tipo`:

| Tipo de taxonomía | Tablas / columnas que se verifican |
|---|---|
| `tipo_disfraz` | `disfraces.tipo` |
| `categoria_vestuario` / `categoria_muneco` | `disfraces.categoria` |
| `subcategoria_vestuario` / `subcategoria_muneco` | `disfraces.subcategoria` |
| `temporada` | `disfraces.temporada` |
| `talla` (adulto/niño) | `disfraces.talla` (filtrado por género del parent) |
| `pieza` | `piezas.nombre` |
| `tipo_lavado` | `ordenes_lavanderia.tipo_lavado` |

- Si **uso = 0** → DELETE físico de la fila en `taxonomias`. Toast: "Valor eliminado".
- Si **uso > 0** → no borra. Toast/diálogo: "No se puede eliminar: {N} registros usan este valor. Desactívalo para ocultarlo de las listas."

## Cambios técnicos

### 1. Migración (DB)

- RPC `public.taxonomia_usage_count(_tipo text, _valor text, _parent text) RETURNS int` con `SECURITY DEFINER`, `search_path = public`. Devuelve el conteo según el mapeo de arriba.
- RPC `public.delete_taxonomia_safe(_id uuid) RETURNS jsonb` con `SECURITY DEFINER`:
  - Valida que el caller sea `admin` (`has_role(auth.uid(),'admin')`), si no → `RAISE EXCEPTION`.
  - Lee la fila, calcula uso con la función anterior.
  - Si uso > 0 → devuelve `{ deleted: false, count: N }`.
  - Si uso = 0 → `DELETE FROM taxonomias WHERE id = _id`, devuelve `{ deleted: true }`.
- Política RLS: no hace falta abrir DELETE a clientes; todo va vía RPC.

### 2. Hook `useTaxonomias.ts`

- `useTaxonomiaUsage(id)` — query opcional usada por el diálogo de confirmación para mostrar el conteo antes de confirmar.
- `useDeleteTaxonomia()` — mutation que llama `supabase.rpc('delete_taxonomia_safe', { _id })`. Invalida `["taxonomias"]`. Maneja respuesta `{deleted:false}` mostrando toast con conteo.

### 3. UI

- `TaxonomiaTable.tsx`: agregar columna acción con botón `Trash2` → abre `AlertDialog`.
- Diálogo muestra: "¿Eliminar '{valor}'?" + (si ya se consultó) "Está en uso por N registros, no se puede eliminar — desactívalo." con botón **Desactivar** alternativo, o "No tiene uso, se eliminará permanentemente."

## Lo que NO cambia

- Schema de `taxonomias` (solo se agregan RPCs).
- Lógica de orden, edición y toggle activo.
- Resto de componentes (DisfrazForm, PiezasBuilder, etc.) — no se tocan.

## Archivos

- **Nueva migración**: RPCs `taxonomia_usage_count` y `delete_taxonomia_safe`.
- **Editar**: `src/hooks/useTaxonomias.ts`, `src/components/catalogos/TaxonomiaTable.tsx`.
