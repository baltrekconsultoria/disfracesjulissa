## Objetivo

Al recepcionar un traslado, sugerir por defecto una ubicación **TEMPORAL** propia de cada almacén destino, y facilitar su selección.

## Cambios

### 1. Base de datos (migración)
- Crear sector **TEMPORAL** (`es_sistema = true`, visible en selects) bajo cada almacén raíz existente.
- Actualizar `fn_auto_create_en_transito` para que, además del `EN TRÁNSITO`, también cree el sector `TEMPORAL` cuando se cree un nuevo almacén raíz.
- Backfill: insertar `TEMPORAL` en los almacenes ya existentes (Breña y Lince) si no existe.

Diferencia clave con `EN TRÁNSITO`:
- `EN TRÁNSITO` sigue siendo invisible (uso interno del trigger).
- `TEMPORAL` es visible y seleccionable como ubicación final válida de recepción.

### 2. `CompletarTrasladoDialog.tsx`
- Al abrir, calcular la ubicación TEMPORAL del almacén destino del traslado y **pre-seleccionarla** en el campo "Ubicación final".
- Añadir un botón rápido **"Usar TEMPORAL"** arriba del select para reasignarla con un clic si el usuario cambió la selección.
- Mostrar un badge informativo: "Sugerido: ubicación temporal del almacén destino. Puedes moverlo a su ubicación definitiva más adelante."
- Mantener filtrado actual (ocultar nodos `EN TRÁNSITO`), pero **incluir** los `TEMPORAL`.

### 3. Hook `useUbicaciones`
- Asegurar que los nodos `TEMPORAL` (es_sistema=true pero nombre='TEMPORAL') no sean filtrados como sistema en este selector.

## Fuera de alcance
- Cambiar el flujo de estados del traslado.
- Mover automáticamente el disfraz desde TEMPORAL a otra ubicación (queda manual vía Inventario/Movimientos).
