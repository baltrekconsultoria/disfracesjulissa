## Objetivo

Aligerar la vista `/traslados` (actualmente las tarjetas se ven muy cargadas y repetitivas) y agregar **filtros por rango de fecha** + **contadores** de cuántos se enviaron / están en tránsito / se recibieron en ese rango.

Solo cambios de UI/presentación en `src/pages/Traslados.tsx` (más un pequeño helper). No se toca DB, hooks de mutación, ni el flujo de negocio.

---

## 1. Barra superior nueva (KPIs + filtros)

Encima de los tabs, una fila compacta con:

- **3 KPI chips** (clicables → cambian el tab activo):
  - `Pendientes: N`
  - `En tránsito: N`
  - `Recepcionados: N`
- **Filtro de rango de fecha** (popover con dos `Calendar` o presets: Hoy / 7d / 30d / Mes actual / Personalizado). Por defecto: **últimos 30 días**.
- **Buscador rápido** (SKU, nombre, contrato, cliente) — input pequeño a la derecha.
- Botón **"Limpiar filtros"**.

Los contadores se calculan sobre el rango seleccionado (campo de fecha: `fecha_solicitud` para pendientes/tránsito, `fecha_recepcion` para recepcionados — o un solo `created_at` para mantener simple; ver sección técnica).

## 2. Tarjeta más limpia (`TrasladoCard`)

Reducir densidad visual:

```text
┌───────────────────────────────────────────┐
│ DJ-000602  PRUEBAS PRUEBAS 01   [Recep.]  │  ← línea 1: SKU + nombre + badge
│ Breña → Lince · Contrato 169 · K. RAMOS   │  ← línea 2: ruta + contrato (1 línea)
│ ▓▓▓▓▓▓▓▓▓▓░░░░  Límite 27/05 (vencido)    │  ← stepper inline + fecha
│                              [Ver] [···]  │  ← acciones colapsadas
└───────────────────────────────────────────┘
```

Cambios concretos:
- **Quitar** el bloque de 3 líneas "Solicitó / Transportó / Recepcionó" del frente — se muestran solo en el detalle (al hacer clic en "Ver"), o en un `HoverCard`/tooltip sobre un avatar pequeño.
- **Combinar** ruta + contrato + cliente en una sola línea con separadores `·`.
- **Stepper y fecha límite** en la misma fila (stepper a la izquierda, fecha a la derecha).
- **Acciones**: el botón principal según estado (Iniciar / Recepcionar) queda visible; "Ver disfraz" y "Cancelar" se mueven a un menú `···` (dropdown). En tab "Recepcionados" solo queda "Ver".
- Reducir `p-4` → `p-3`, `space-y-2` → `space-y-1.5`, tipografías un punto más chicas.
- Mantener el `border-l-4` de urgencia (es información útil y barata visualmente).

## 3. Grid

- Pasar a `sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4` para aprovechar mejor monitores anchos ahora que las tarjetas son más bajas.
- `gap-3` → `gap-2`.

## 4. Estado vacío y header

- El subtítulo largo ("Flujo simplificado: Pendiente → En tránsito → …") se mueve a un tooltip sobre el ícono de info junto al título — el header queda en una sola línea.

---

## Detalles técnicos

**Archivo principal:** `src/pages/Traslados.tsx` (reescritura parcial — header, filtros, tarjeta, grid).

**Nuevos helpers internos** dentro del mismo archivo (sin nuevos archivos):
- `useTrasladosRange(range)` — un solo query que trae **todos los estados** dentro del rango `[from, to]` filtrando por:
  - `fecha_solicitud` ≥ from para pendientes/en_tránsito
  - `fecha_recepcion` entre from y to para recepcionados
  - se hace en una sola llamada con `or(...)` o se mantienen 3 queries en paralelo con `useQueries`. Voto por **3 queries en paralelo** (más simple, mismo cache key pattern).
- Counts = `data.length` de cada query.

**Filtros de fecha** — usar `react-day-picker` (ya viene con `Calendar` de shadcn) dentro de un `Popover`. Presets como botones rápidos.

**Búsqueda** — filtrado client-side sobre los resultados ya traídos (no toca el query).

**Menú de acciones** — `DropdownMenu` de shadcn (ya en el proyecto).

**Sin cambios en:**
- `useTraslados.ts` (hooks de mutación intactos)
- `CompletarTrasladoDialog.tsx`, `TrasladoDetailDialog.tsx`, `ComentarioPromptDialog.tsx`
- Schema, RLS, edge functions

---

## Fuera de alcance

- Cambios en el flujo de negocio (transiciones, permisos, validaciones).
- Exportar a Excel/PDF (puede ser una iteración posterior).
- Filtros por almacén/usuario (se pueden agregar después si lo pides).
