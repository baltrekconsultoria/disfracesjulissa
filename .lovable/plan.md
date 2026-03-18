

## Plan: Sistema unificado de prioridad (Alta/Media/Baja) en todo el aplicativo

### Resumen
Reemplazar el sistema actual de prioridad binario (normal/urgente) en lavandería por un sistema de 3 niveles (alta, media, baja) con colores (rojo, amarillo, verde). Agregar prioridad a la tabla de taller. Mostrar selector de prioridad en Recepción al confirmar devolución, y mostrar la prioridad en las vistas de Lavandería y Taller.

---

### 1. Migración de base de datos

- Crear nuevo enum `orden_prioridad` con valores: `alta`, `media`, `baja`
- Agregar columna `prioridad` a `ordenes_taller` (default `media`, usando el nuevo enum)
- Alterar columna `prioridad` en `ordenes_lavanderia`: cambiar de `orden_lavanderia_prioridad` a `orden_prioridad`, migrando datos existentes (`normal` → `media`, `urgente` → `alta`)
- Eliminar enum `orden_lavanderia_prioridad` después de la migración

### 2. Hooks

**`useLavanderia.ts`**:
- Cambiar tipo `OrdenLavanderiaPrioridad` de `"normal" | "urgente"` → `"alta" | "media" | "baja"`
- Exportar constante compartida `PRIORIDADES` con labels y colores

**`useTaller.ts`**:
- Agregar campo `prioridad` al tipo `OrdenTaller` e `OrdenTallerInsert`
- Importar/usar el mismo tipo de prioridad

**`useAlquileres.ts`**:
- En `useDevolucionAlquiler`, pasar `prioridad` al crear la orden de lavandería automática tras devolución

### 3. UI — Constante compartida de prioridad

Crear badge de prioridad reutilizable con colores:
- **Alta**: rojo (`bg-destructive/10 text-destructive`)
- **Media**: amarillo (`bg-warning/10 text-warning`)
- **Baja**: verde (`bg-success/10 text-success`)

### 4. Recepción (`Recepcion.tsx`)
- Agregar selector de prioridad (Alta/Media/Baja) en el formulario de devolución, entre la inspección de piezas y los comentarios
- Pasar la prioridad seleccionada al hook de devolución que crea la orden de lavandería

### 5. Lavandería (`Lavanderia.tsx`)
- Actualizar el selector de prioridad en el formulario "Enviar a Lavandería" con las 3 opciones
- Actualizar la columna de prioridad en la tabla para mostrar badge con color
- Actualizar el detalle de orden para mostrar badge de prioridad

### 6. Taller (`Taller.tsx`)
- Agregar selector de prioridad en el formulario "Enviar a Taller"
- Agregar columna "Prioridad" en la tabla de órdenes
- Mostrar badge de prioridad en el detalle de orden
- Propagar prioridad cuando lavandería envía a taller

---

### Archivos a modificar
1. Migración SQL (nuevo enum, alter tables)
2. `src/hooks/useLavanderia.ts`
3. `src/hooks/useTaller.ts`
4. `src/hooks/useAlquileres.ts`
5. `src/pages/Recepcion.tsx`
6. `src/pages/Lavanderia.tsx`
7. `src/pages/Taller.tsx`

