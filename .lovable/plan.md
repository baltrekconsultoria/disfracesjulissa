

## Plan: Comentarios descriptivos + badge visual de reingreso con contador

### Contexto
Cada orden de lavandería es un registro independiente. Si un disfraz pasa por Taller 3 veces, habrá 3 órdenes de lavandería con `origen = 'taller'`. El plan original funciona bien para un solo reingreso, pero con múltiples reingresos conviene mostrar cuántas veces ha reingresado.

### Solución

**1. Migración SQL: columna `origen` en `ordenes_lavanderia`**
- Agregar `origen TEXT DEFAULT NULL` (valores: `'recepcion'`, `'taller'`, `NULL`)

**2. Comentario descriptivo (`src/hooks/useTaller.ts`)**
- Reemplazar `"Desde taller #b073e05b"` por: `"Reingreso post-taller (costura) — DJ-000081"`
- Pasar `sku` y `tipoTrabajo` como parámetros al mutation
- Setear `origen: 'taller'` en el insert

**3. Badge con contador en Lavandería (`src/pages/Lavanderia.tsx`)**
- Cuando `origen === 'taller'`, mostrar badge `🔧 Reingreso`
- Consultar cuántas órdenes de lavandería con `origen = 'taller'` existen para ese mismo `disfraz_id` (anteriores o incluyendo la actual)
- Si hay más de 1 reingreso, mostrar el número: `🔧 Reingreso x2`, `🔧 Reingreso x3`
- Esto se calcula en el query existente o con un conteo adicional agrupado

**4. En el detalle de la orden**
- Bloque destacado (fondo rojo/naranja claro) indicando "Proviene de Taller" con el comentario de lavandería previo
- Si es reingreso múltiple, mostrar texto: "Este disfraz ha reingresado desde taller N veces"

**5. Actualizar tipos (`src/hooks/useLavanderia.ts`)**
- Agregar `origen` a `OrdenLavanderia` interface

### Resultado visual
```text
┌──────────┬────────────────────────────────────────────┬───────────┐
│ Fecha    │ Disfraz                                    │ Estado    │
├──────────┼────────────────────────────────────────────┼───────────┤
│ 18/03/26 │ DJ-000080 — Hada  🔧 Reingreso            │ Pendiente │
│ 20/03/26 │ DJ-000080 — Hada  🔧 Reingreso x2         │ Pendiente │
│ 15/03/26 │ DJ-000081 — Pirata                        │ En proceso│
└──────────┴────────────────────────────────────────────┴───────────┘
```

### Archivos a modificar
- 1 migración SQL (columna `origen`)
- `src/hooks/useTaller.ts` — comentario descriptivo + `origen: 'taller'`
- `src/hooks/useLavanderia.ts` — tipo + lógica de conteo
- `src/pages/Lavanderia.tsx` — badge con contador + bloque detalle

