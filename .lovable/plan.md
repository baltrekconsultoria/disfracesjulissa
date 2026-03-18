## Plan: Sistema unificado de prioridad (Alta/Media/Baja) — COMPLETADO ✅

### Cambios realizados

1. **Migración DB**: Nuevo enum `orden_prioridad` (alta, media, baja). Columna `prioridad` agregada a `ordenes_taller`. Columna `prioridad` en `ordenes_lavanderia` migrada de `orden_lavanderia_prioridad` a `orden_prioridad` (normal→media, urgente→alta). Enum antiguo eliminado.

2. **Constantes compartidas**: `src/lib/prioridad.ts` con tipo `OrdenPrioridad`, constante `PRIORIDADES` con labels y colores, y función `getPrioridadConfig`. Badge reutilizable `PrioridadBadge`.

3. **Hooks actualizados**: `useAlquileres` pasa prioridad al crear orden de lavandería desde devolución. `useLavanderia` propaga prioridad al enviar a taller. `useTaller` soporta campo prioridad.

4. **UI**: Recepción muestra selector visual de prioridad (Alta/rojo, Media/amarillo, Baja/verde). Lavandería usa las 3 opciones en formulario y tabla. Taller muestra columna y badge de prioridad en tabla y detalle.
