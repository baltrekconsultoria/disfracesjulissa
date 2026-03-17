
Problema confirmado: el disfraz `PRUEBA 200` quedó con `activo = false`, pero `estado_general = disponible`. Verifiqué además que `public.compute_estado_general(id)` para ese mismo registro ya devuelve `baja`, así que el problema no está en el badge ni en el filtro, sino en cómo se recalcula el estado al momento de la baja.

Qué está pasando:
- La baja lógica desde `src/hooks/useDisfraces.ts` sí marca `activo = false`.
- El badge ya soporta `baja` correctamente en `src/components/inventory/EstadoBadge.tsx`.
- El error está en la lógica de base de datos creada en `supabase/migrations/20260217175918_0d3dac33-293c-480e-9b24-2c4c21a8b3d3.sql`:
  - `trg_estado_general_disfraces` es un `BEFORE INSERT OR UPDATE`
  - dentro llama a `compute_estado_general(NEW.id)`
  - pero esa función consulta la fila guardada en tabla (`SELECT activo FROM disfraces WHERE id = ...`)
  - en un `BEFORE UPDATE`, esa consulta todavía ve el valor anterior (`activo = true`), por eso deja `disponible` en vez de `baja`

Plan de corrección:
1. Crear una migración para corregir `trg_recompute_estado_disfraces`.
   - Haré que el trigger use `NEW.activo` directamente.
   - Regla:
     - si `NEW.activo = false` => `NEW.estado_general = 'baja'`
     - si `NEW.activo = true` => recalcular por piezas:
       - dañada/perdida => `incompleto`
       - en reparación => `no_disponible`
       - caso contrario => `disponible`

2. Mantener `compute_estado_general(...)` como función de apoyo para recálculos sobre registros ya persistidos, pero evitar usarla sola para decidir el estado dentro del `BEFORE UPDATE` cuando cambia `activo`.

3. Hacer un ajuste de datos para corregir registros ya afectados.
   - Aplicaré una actualización para recomputar `estado_general` de los disfraces inconsistentes, incluyendo `PRUEBA 200`.
   - Así quedarán alineados `activo` y `estado_general`.

4. Ajuste menor en frontend para consistencia de caché.
   - En `src/hooks/useDisfraces.ts`, invalidaré también la query individual `["disfraz"]` al dar de baja/reactivar, para evitar que algún detalle abierto siga mostrando el estado viejo temporalmente.

Resultado esperado:
- Al dar de baja un disfraz, se verá con estado `Baja` inmediatamente.
- Al filtrar por `Baja`, aparecerá correctamente.
- `PRUEBA 200` dejará de mostrarse como `Disponible`.

Nota técnica:
- El estilo gris de la fila viene de `InventoryList.tsx` por `!d.activo && "opacity-60"`. Eso es independiente del bug. Después de la corrección, seguirá viéndose como inactivo, pero con badge/estado `Baja`, que es lo correcto funcionalmente.

Archivos a tocar:
- `supabase/migrations/...` nueva migración correctiva
- `src/hooks/useDisfraces.ts` para invalidación de caché
