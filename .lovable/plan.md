

## Plan: Reducir debounce del scanner QR de 200ms a 50ms

### Cambio

En `src/hooks/useQRScanner.ts`, cambiar el valor por defecto del parámetro `debounceMs` de `200` a `50`.

### Detalle

- Línea 20: cambiar `debounceMs = 200` → `debounceMs = 50`
- Esto solo afecta el tiempo de espera antes de verificar si el texto contiene un patrón QR
- No modifica datos, no altera queries, no cambia lógica de detección ni búsqueda
- La búsqueda por texto en InventoryList tiene su propio debounce separado (350ms via `useDebounce`) que no se toca
- Todos los módulos que usan `useQRScanner` se benefician automáticamente

### Archivo a modificar
- `src/hooks/useQRScanner.ts` (línea 20)

