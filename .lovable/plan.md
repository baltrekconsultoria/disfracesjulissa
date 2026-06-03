## Diagnóstico de DJ-000458

El alquiler de DJ-000458 ya fue **devuelto con daños** (estado `observado`, contrato N° 000123, el 20/05/2026). Por eso Recepción dice "No se encontraron alquileres activos".

Pero el disfraz quedó marcado en inventario como **Alquilado** — hay una desincronización.

### Causa raíz

El trigger `sync_alquiler_to_disfraz` libera el disfraz solo cuando el alquiler pasa a (`devuelto`, `perdido`, `vencido`), pero **no contempla `observado`**. Resultado: cualquier devolución con daños deja al disfraz "colgado" como Alquilado.

Además, en `useDevolucionAlquiler` (hook) y otros flujos parecidos, no se actualiza explícitamente el estado del disfraz cuando el alquiler se cierra con `observado` o `perdido`.

## Plan

### 1. Arreglar el trigger `sync_alquiler_to_disfraz`
Incluir `observado` y `perdido` en la rama de cierre:
- `observado` → disfraz pasa a `observado` (requiere inspección).
- `perdido` → disfraz pasa a `perdido`.
- `devuelto` → disfraz pasa a `lavanderia` (ya se crea orden automática) en vez de `disponible`, así respeta el ciclo obligatorio Recepción → Lavandería → Inventario.
- `vencido` → mantiene comportamiento actual.

### 2. Corrección masiva de datos históricos
Detectar y arreglar TODOS los disfraces con desincronización similar (un solo sweep idempotente):

- Disfraz en `alquilado`/`reservado` cuyo último alquiler esté en `observado` → disfraz pasa a `observado`.
- Disfraz en `alquilado`/`reservado` cuyo último alquiler esté en `perdido` → disfraz pasa a `perdido`.
- Disfraz en `alquilado`/`reservado` cuyo último alquiler esté en `devuelto` y no tenga orden de lavandería/taller activa → disfraz pasa a `disponible`; si tiene orden activa, pasa al estado que corresponda (`lavanderia` o `mantenimiento`).
- Disfraz en `alquilado` SIN ningún alquiler vigente ni cerrado reciente → pasa a `disponible`.

Se registra cada corrección en `movimientos` con motivo "Corrección automática de estado" para trazabilidad.

### 3. Mejorar UX en Recepción (`src/pages/Recepcion.tsx`)
Ampliar la búsqueda por SKU para detectar el **último alquiler no-activo** cuando no hay activos, y mostrar mensaje informativo en vez del genérico "No se encontraron alquileres activos":

- Si el último alquiler está en `observado`: "Este disfraz ya fue devuelto el dd/mm/yyyy con observaciones. Está pendiente de inspección."
- Si está en `devuelto`: "Este disfraz ya fue devuelto el dd/mm/yyyy. Está en Lavandería."
- Si está en `perdido`: "Este disfraz fue marcado como perdido el dd/mm/yyyy."
- Si nunca tuvo alquiler: "Este disfraz no tiene alquiler activo ni historial reciente."

También mostrar la tarjeta de info del disfraz (SKU, nombre, estado, ubicación, último cliente) aunque no haya alquiler activo, igual que cuando sí lo hay.

### 4. Arreglar `useDevolucionAlquiler` (hook)
Pequeño ajuste defensivo: aunque el trigger ya cubrirá el caso, dejar explícito en el hook que tras una devolución con daños el flujo refresca el cache del disfraz (`disfraces`, `disfraz`) para que la UI lo refleje al instante.

## Detalles técnicos

- **Migración 1**: `CREATE OR REPLACE FUNCTION sync_alquiler_to_disfraz` con la nueva lógica para `observado`/`perdido`/`devuelto→lavanderia`.
- **Migración 2 (data fix)**: UPDATE masivo + inserts en `movimientos` (idempotente, seguro de re-ejecutar).
- **Código**: `src/pages/Recepcion.tsx` (query ampliada + render diferenciado) y `src/hooks/useAlquileres.ts` (invalidaciones extra).

## Preguntas antes de implementar

1. Cuando un alquiler se cierra como **`devuelto` sin daños**, ¿el disfraz debe quedar en **`lavanderia`** (ciclo obligatorio que ya tienen documentado) o seguir cayendo directo a **`disponible`** como hoy?
2. Para la corrección histórica masiva: ¿la aplico a **todos** los disfraces afectados, o prefieres que primero te muestre un listado en pantalla para revisar antes de tocar?