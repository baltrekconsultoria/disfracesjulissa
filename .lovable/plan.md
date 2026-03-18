## Plan: Comentarios descriptivos + badge visual de reingreso con contador — COMPLETADO ✅

### Cambios realizados

1. **Migración DB**: Columna `origen TEXT DEFAULT NULL` agregada a `ordenes_lavanderia`. Valores posibles: `'taller'`, `'recepcion'`, `NULL`.

2. **Comentarios descriptivos (`useTaller.ts`)**: Reemplazado `"Desde taller #id"` por `"Reingreso post-taller (Costura) — DJ-000081"`. Se pasan `sku` y `tipoTrabajo` al mutation. Se setea `origen: 'taller'` al crear orden de lavandería desde taller.

3. **Badge visual en Lavandería**: Badge rojo `🔧 Reingreso` en la tabla cuando `origen === 'taller'`. Contador automático `x2`, `x3` si hay múltiples reingresos del mismo disfraz en la página actual.

4. **Detalle de orden**: Bloque destacado rojo "Proviene de Taller" con el comentario descriptivo cuando la orden tiene `origen === 'taller'`.

5. **Tipos actualizados**: Campo `origen` agregado a la interfaz `OrdenLavanderia` en `useLavanderia.ts`.
