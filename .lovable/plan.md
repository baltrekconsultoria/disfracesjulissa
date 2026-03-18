

## Plan: Comentarios separados por módulo (Recepción → Lavandería → Taller)

### Problema actual
Todos los módulos comparten un solo campo `comentarios`. Cuando Recepción crea una orden de lavandería, sus comentarios se guardan ahí, pero Lavandería los sobreescribe al completar. Lo mismo ocurre con Taller.

### Solución

#### 1. Migración de base de datos

Agregar columnas separadas para comentarios de cada módulo:

**Tabla `ordenes_lavanderia`:**
- Agregar `comentarios_recepcion TEXT` — lo que Recepción escribió al crear la orden

**Tabla `ordenes_taller`:**
- Agregar `comentarios_recepcion TEXT` — comentarios originales de Recepción
- Agregar `comentarios_lavanderia TEXT` — comentarios de Lavandería al enviar a Taller

El campo `comentarios` existente en cada tabla se mantiene como el campo propio del módulo (Lavandería escribe en `comentarios` de lavandería, Taller escribe en `comentarios` de taller).

#### 2. Actualizar flujo de datos en hooks

**`src/hooks/useAlquileres.ts`** — Al crear orden de lavandería automática desde Recepción:
- Guardar comentarios en `comentarios_recepcion` en vez de `comentarios`

**`src/hooks/useLavanderia.ts`** — Al completar lavandería y enviar a taller:
- Pasar `comentarios_recepcion` de la orden de lavandería a la orden de taller
- Guardar los comentarios post-lavado como `comentarios_lavanderia` en la orden de taller

**`src/hooks/useTaller.ts`** — Al crear orden desde taller (si viene de lavandería):
- Recibir y guardar `comentarios_recepcion` y `comentarios_lavanderia`

#### 3. Actualizar UI

**`src/pages/Lavanderia.tsx`** (DetalleOrdenDialog):
- Mostrar `comentarios_recepcion` como campo de solo lectura con etiqueta "📋 Comentarios de Recepción" (fondo diferenciado)
- El campo editable existente "Comentarios post-lavado" se mantiene para Lavandería

**`src/pages/Taller.tsx`** (DetalleOrdenTallerDialog):
- Mostrar `comentarios_recepcion` como campo de solo lectura: "📋 Comentarios de Recepción"
- Mostrar `comentarios_lavanderia` como campo de solo lectura: "🧼 Comentarios de Lavandería"
- El campo editable "Comentarios de reparación" se mantiene para Taller

Los campos de solo lectura se mostrarán en bloques con fondo `bg-muted/50` y borde izquierdo de color para diferenciarlos visualmente.

### Archivos a modificar
- **Migración SQL** — agregar 3 columnas nuevas (2 tablas)
- `src/hooks/useAlquileres.ts` — usar `comentarios_recepcion`
- `src/hooks/useLavanderia.ts` — pasar comentarios al crear orden taller, leer `comentarios_recepcion`
- `src/hooks/useTaller.ts` — tipos actualizados
- `src/pages/Lavanderia.tsx` — mostrar comentarios de Recepción (solo lectura)
- `src/pages/Taller.tsx` — mostrar comentarios de Recepción y Lavandería (solo lectura)

