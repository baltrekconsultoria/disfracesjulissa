

## Plan: Corregir flujo Taller → Lavandería (bug de prioridad)

### Problema
Cuando se completa una orden de taller y se envía de vuelta a lavandería, el código en `useTaller.ts` línea 195 inserta `prioridad: "normal"` en `ordenes_lavanderia`. Ese valor ya no existe — el enum actual solo acepta `alta`, `media`, `baja`. Esto causa un error de base de datos y la orden de lavandería no se crea.

### Solución

**Archivo: `src/hooks/useTaller.ts`**
- Agregar `prioridad` como parámetro opcional en la función `useCompletarTaller` (tipo `OrdenPrioridad`)
- Cambiar `prioridad: "normal"` → usar el valor recibido, con fallback a `"media"`

**Archivo: `src/pages/Taller.tsx`**
- En `handleCompletar`, pasar `prioridad: orden.prioridad` al llamar `completar.mutateAsync`

### Resultado
La orden de lavandería creada desde taller heredará la prioridad original, y los botones de lavandería (iniciar, comentar, terminar) funcionarán normalmente para la nueva orden.

