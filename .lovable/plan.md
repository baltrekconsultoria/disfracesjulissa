## Plan: Unificación de estados + Mejora escaneo Recepción — COMPLETADO ✅

### Cambios realizados

1. **Migración DB**: Eliminados triggers (`trg_estado_general_disfraces`, `trg_recompute_estado_piezas`), funciones (`compute_estado_general`, `trg_recompute_estado_disfraces`, `trg_recompute_estado_piezas`), columna `estado_general` y enum `disfraz_estado_general`.

2. **Hooks actualizados**: Todos los hooks usan solo `estado_alquiler` (7 estados). `useAlquileres` actualiza a `alquilado` al crear alquiler. `useLavanderia`/`useTaller` actualizan a `disponible` al completar → inventario.

3. **UI unificada**: `EstadoBadge` ahora muestra los 7 estados de alquiler. Se eliminó `EstadoInfoTooltip`. Movimientos y Trazabilidad usan los nuevos labels.

4. **Recepción mejorada**: Al escanear QR siempre muestra tarjeta informativa primero. Si hay alquiler activo, muestra datos del cliente + botón "Registrar Devolución". Si no, muestra último alquiler como referencia.
