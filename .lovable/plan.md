# Módulo de Mantenimiento de Catálogos (Listas Desplegables)

Confirmado con el usuario:
- **Solo se editan las listas de texto libre** (Grupo A). Los enums del sistema (estados, prioridad, género, condición, tipo de movimiento, etc.) NO se tocan.
- **Géneros fijos:** solo Adulto y Niño. No se permite agregar nuevos.
- **Acceso 100% solo `admin`.**

## Alcance — Listas editables

| # | Lista | Notas |
|---|---|---|
| 1 | Tipo de Disfraz | Vestuario / Muñeco (texto libre) |
| 2 | Categoría Vestuario | ANIME, DISNEY, PELICULA, etc. |
| 3 | Subcategorías Vestuario | BATMAN, AVATAR, etc. |
| 4 | Categoría Muñeco | PAYASOS, HADAS, etc. |
| 5 | Subcategorías Muñeco | (hoy vacía) |
| 6 | Temporadas | HALLOWEEN, NAVIDAD, etc. |
| 7 | Tallas Adulto | XS…XXL (parent fijo: `adulto`) |
| 8 | Tallas Niño | 1…16 (parent fijo: `niño`) |
| 9 | Piezas predefinidas | BLUSA, CAPA, etc. |
| 10 | Tipos de Lavado | Lavandería (campo `tipo_lavado` text) |

Géneros, condición, estados, prioridad, tipos de trabajo de taller, tipos de movimiento, tipos de ubicación → **fuera del módulo**, siguen hardcodeados.

## 1. Base de datos

Tabla única `taxonomias`:

```text
id            uuid pk
tipo          text   -- 'tipo_disfraz' | 'categoria_vestuario' | 'subcategoria_vestuario'
                    -- | 'categoria_muneco' | 'subcategoria_muneco'
                    -- | 'temporada' | 'talla' | 'pieza' | 'tipo_lavado'
valor         text   -- UPPERCASE
parent_valor  text null  -- p.ej. talla "M" cuelga de género "adulto"
orden         int    default 0
activo        bool   default true
created_at, updated_at, created_by
UNIQUE (tipo, valor, parent_valor)
```

**RLS:**
- SELECT: cualquier `authenticated` (las listas se usan en toda la app).
- INSERT/UPDATE: solo `admin` vía `has_role(auth.uid(), 'admin')`.
- Sin DELETE: soft delete con `activo=false` para no romper disfraces existentes.

**Seed:** migración inserta 1:1 los valores actuales desde `useDisfraces.ts`.

**Auditoría:** trigger usando `fn_audit_trigger` existente.

## 2. Hook

`src/hooks/useTaxonomias.ts`:
- `useTaxonomias(tipo, { parent?, soloActivos = true })` — cacheado con React Query.
- `useCreateTaxonomia`, `useUpdateTaxonomia`, `useToggleTaxonomia`, `useReorderTaxonomia`.
- Las constantes hardcodeadas se mantienen como **fallback** (`?? CONSTANTE_LEGACY`) mientras se migra.

## 3. UI — Página `/catalogos` (solo admin)

```text
┌──────────────────────────────────────────────────────────────┐
│ Catálogos                                                    │
├──────────────────────────────────────────────────────────────┤
│ [Tabs verticales]            │  Tabla del catálogo            │
│  • Tipo de Disfraz           │  ┌──────────────────────────┐  │
│  • Cat. Vestuario            │  │ Valor │ Orden │ ✓ │ ⋮   │  │
│  • Subcat. Vestuario         │  │ ANIME │  2    │ ✓ │     │  │
│  • Cat. Muñeco               │  └──────────────────────────┘  │
│  • Subcat. Muñeco            │  [+ Agregar]   [Buscar]        │
│  • Temporadas                │                                │
│  • Tallas Adulto             │                                │
│  • Tallas Niño               │                                │
│  • Piezas                    │                                │
│  • Tipos de Lavado           │                                │
└──────────────────────────────────────────────────────────────┘
```

Acciones por fila: agregar, editar valor, reordenar (drag handle), activar/desactivar.

**Validaciones:**
- Único por `tipo + valor + parent`.
- Texto se fuerza a UPPERCASE al guardar (regla del proyecto).
- Al desactivar un valor en uso → advertencia con cuántos disfraces lo usan (no bloquea).

## 4. Integración en formularios

Reemplazar imports de constantes por `useTaxonomias('xxx')` en:
- `src/components/inventory/DisfrazForm.tsx`
- `src/components/inventory/alta/PiezasBuilder.tsx`
- `src/components/inventory/InventoryList.tsx` (filtros)
- Formularios de Lavandería (`tipo_lavado`)

Sin cambios visuales: los `<Select>` siguen igual, solo cambia la fuente de datos.

## 5. Permisos y navegación

- Sidebar: entrada **"Catálogos"** solo si `has_role('admin')`.
- Ruta `/catalogos` envuelta en `ProtectedRoute` + check admin (redirige a `/` si no lo es).
- Agregar `catalogos` al array `MODULES` de `src/lib/constants.ts`.

## 6. Archivos

**Crear:**
- `supabase/migrations/<ts>_taxonomias.sql` — tabla, RLS, trigger audit, seed.
- `src/hooks/useTaxonomias.ts`
- `src/pages/Catalogos.tsx`
- `src/components/catalogos/TaxonomiaTable.tsx`
- `src/components/catalogos/TaxonomiaFormDialog.tsx`

**Editar:**
- `src/App.tsx` (ruta)
- `src/components/layout/AppSidebar.tsx` (link admin)
- `src/lib/constants.ts` (módulo)
- Formularios listados en sección 4

## Lo que NO cambia

- Enums de Postgres (estados, género, condición, prioridad, etc.).
- Esquema de `disfraces`, `piezas`, `alquileres`.
- Triggers existentes.
- Datos en producción (seed garantiza paridad 1:1).
