## Problema

En **Lavandería** (y **Taller**) el buscador del listado solo funciona si pegas/escaneas el SKU (`DJ-000045`). Si escribes el **nombre** del disfraz (ej. `OSO CUTE`):

1. No se dispara nada hasta que presionas Enter (no hay búsqueda en vivo).
2. Al presionar Enter, la consulta hace `ilike` solo sobre la columna `sku`, así que cualquier texto que no sea parte del SKU devuelve "SKU no encontrado".

Por eso `DJ-000045` funciona y `OSO CUTE` no.

## Solución propuesta

Convertir el campo en un **buscador con autocompletado** que acepta SKU **o** nombre, manteniendo el comportamiento de escáner QR.

### Cambios

**1. `src/pages/Lavanderia.tsx`** (líneas ~371-421)
- Mientras el usuario escribe (≥2 caracteres, con debounce ~250ms), consultar `disfraces` con `.or("sku.ilike.%q%,nombre.ilike.%q%")` limit 8 y mostrar un popover de sugerencias debajo del input (SKU — Nombre — Talla).
- Click en una sugerencia → fija `scanFilter` al `id` y muestra el badge actual.
- Enter sin selección: si hay exactamente 1 resultado, lo aplica; si no, abre el popover. Mantener `extractDisfrazIdFromScan` al inicio para que un QR escaneado siga resolviéndose inmediatamente (sin abrir el popover).
- Mantener el botón X para limpiar.

**2. `src/pages/Taller.tsx`** (línea ~339-370)
- Aplicar exactamente el mismo patrón (el código es paralelo).

**3. Reutilización**
- Extraer un componente `DisfrazScanSearch` en `src/components/inventory/DisfrazScanSearch.tsx` que encapsule input + escáner QR + autocompletado, y reciba `onSelect(disfraz)` y `onClear()`. Lavandería y Taller lo usan.

### Detalles técnicos

- Query: `supabase.from("disfraces").select("id, sku, nombre, talla").or(\`sku.ilike.%${q}%,nombre.ilike.%${q}%\`).eq("activo", true).limit(8)`.
- Debounce con el hook existente `useDebounce`.
- Popover con `Command` (cmdk) ya disponible en `src/components/ui/command.tsx` para navegación con teclado.
- El escáner HID sigue funcionando: si el texto entrante matchea `extractDisfrazIdFromScan` (UUID embebido), se resuelve directo sin abrir popover, preservando el flujo actual de 400ms cooldown.

### Verificación

- Escribir `OSO` muestra lista con `DJ-000045 — OSO CUTE CREMA HOMBRE` y demás coincidencias; al seleccionar, la tabla se filtra.
- Escribir `DJ-000045` y Enter sigue filtrando como antes.
- Escanear QR físico sigue funcionando sin abrir popover.
- Botón X limpia filtro y devuelve listado completo.