

## Plan: Recepción — Botones de categoría y filtro de estados actualizado

### 1. Botones de categoría (Vestuario / Muñeco)

Agregar dos botones tipo toggle encima del historial de recepciones. Al presionar uno, se filtra la tabla mostrando solo alquileres cuyo disfraz pertenece a esa categoría (`disfraces.categoria`). Los valores en BD son `vestuario` y `muñeco`.

**Implementación en `src/pages/Recepcion.tsx`:**
- Nuevo state `categoriaFilter` con valores `"vestuario" | "muñeco"`, default `"vestuario"`
- Dos botones estilo toggle (similar a tabs) antes del filtro de estado
- Pasar `categoriaFilter` al hook `useAlquileres`

**Implementación en `src/hooks/useAlquileres.ts`:**
- Agregar parámetro `categoria` a `AlquilerFetchParams`
- En la query, hacer un join filtrado: buscar primero los `disfraz_id` que coincidan con la categoría, o usar el filtro sobre la relación `disfraces.categoria`

### 2. Actualizar filtro de estados

Reemplazar los estados actuales del dropdown (activo, reservado, devuelto, observado, vencido) con los 7 estados del `estado_alquiler` del disfraz: **disponible, alquilado, reservado, devuelto, observado, perdido, vencido**.

Esto implica filtrar por `disfraces.estado_alquiler` en vez de `alquileres.estado`, ya que los estados solicitados corresponden al campo manual del disfraz, no al estado del registro de alquiler.

**Enfoque:** Cambiar la query del historial para filtrar por `disfraces.estado_alquiler` y mostrar los disfraces con ese estado junto a su último alquiler asociado.

**Alternativa más simple:** Mantener la query sobre `alquileres` pero actualizar el `AlquilerEstado` type para incluir los nuevos valores y mapearlos. Sin embargo, el enum de alquileres en BD solo tiene: `reservado, activo, devuelto, vencido, observado` — no tiene `disponible`, `alquilado`, `perdido`.

**Decisión:** Actualizar el enum `alquiler_estado` en la BD para incluir `alquilado` y `perdido`, y mapear `activo` → mostrar como "Alquilado" en la UI. Para `disponible`, no aplica a alquileres (un alquiler no es "disponible"), así que se omite del filtro de alquileres. El filtro quedará: **alquilado (=activo), reservado, devuelto, observado, perdido, vencido**.

### Archivos a modificar
- `src/pages/Recepcion.tsx` — botones categoría + filtro actualizado
- `src/hooks/useAlquileres.ts` — parámetro categoría en query + actualizar labels
- **Migración SQL** — agregar `perdido` al enum `alquiler_estado`

