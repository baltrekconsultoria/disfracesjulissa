

## Plan: Checklist de piezas en Recepción con cobro adicional por daños

### Contexto
Al recepcionar un disfraz, el operador necesita verificar el estado de cada pieza (OK/Dañado) antes de registrar el ingreso. Si hay daños, se puede registrar un cobro adicional al cliente. El estado del alquiler cambia según el resultado de la inspección.

### 1. Migración de base de datos
- Agregar valor `'observado'` al enum `alquiler_estado` para representar devoluciones con daños detectados.

### 2. Cambios en `src/pages/Recepcion.tsx`
- Al seleccionar un alquiler, **cargar automáticamente las piezas** del disfraz usando `usePiezasByDisfraz` (ya existe en `useLavanderia.ts`).
- Mostrar un **checklist de piezas** entre la info del alquiler y la fecha/comentarios:
  - Cada pieza muestra su nombre y dos opciones: ✅ OK / ⚠️ Dañado
  - Si una pieza se marca como "Dañado", aparece un campo de observación opcional para esa pieza
- Si **alguna pieza está dañada**, aparece un campo de **"Cobro adicional por daños"** (monto numérico, opcional)
- Al registrar:
  - Si todas las piezas OK → estado = `devuelto`, flujo normal a lavandería
  - Si alguna pieza dañada → estado = `observado`, igual pasa a lavandería pero con las notas de daños

### 3. Cambios en `src/hooks/useAlquileres.ts`
- Actualizar `useDevolucionAlquiler` para recibir:
  - `piezasInspeccion`: array de `{ id, estado: 'ok' | 'dañado', observacion? }`
  - `cobroAdicional`: number | null
- La mutación actualiza el estado de cada pieza en la tabla `piezas`
- Determina el estado del alquiler (`devuelto` vs `observado`) según si hay daños
- Incluye el cobro adicional en las notas del alquiler
- Actualizar `ALQUILER_ESTADOS` para incluir "Observado"

### 4. Actualizar historial en Recepción
- Agregar color para estado `observado` (naranja/amber)
- Mostrar el estado "Observado" en el filtro del Select

### Archivos afectados
- `supabase/migrations/` — nueva migración para agregar `observado` al enum
- `src/hooks/useAlquileres.ts` — ampliar mutación y tipos
- `src/pages/Recepcion.tsx` — checklist de piezas + cobro adicional

