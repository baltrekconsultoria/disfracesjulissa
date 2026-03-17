

## Diagnóstico

Actualmente el soporte de escaneo QR existe en: Recepción, Trazabilidad, Lavandería y Taller. Falta en:

1. **Inventario** (`src/components/inventory/InventoryList.tsx`) — El campo de búsqueda no detecta URLs de QR. Al escanear, pega la URL completa como texto de búsqueda, que no coincide con ningún SKU.
2. **Movimientos** (`src/pages/Movimientos.tsx`) — Mismo problema: búsqueda por texto sin detección de QR.

Trazabilidad ya funciona correctamente con QR.

## Plan

### 1. Inventario — Agregar detección QR al campo de búsqueda

En `src/components/inventory/InventoryList.tsx`:
- Importar `extractDisfrazIdFromScan` y `fetchDisfrazById` desde `useScannerInput`
- Agregar `onKeyDown` al `Input` de búsqueda: al presionar Enter, detectar si es URL QR
- Si es QR: buscar el disfraz por UUID, y si existe, abrir directamente el `DisfrazDetail` (seteando `detailDisfraz`) con los datos completos
- Si no es QR: mantener el comportamiento actual de búsqueda por texto

### 2. Movimientos — Agregar detección QR al campo de búsqueda

En `src/pages/Movimientos.tsx`:
- Importar `extractDisfrazIdFromScan` y `fetchDisfrazById`
- Agregar `onKeyDown` al `Input` de búsqueda: al detectar QR, extraer el SKU del disfraz y setearlo como filtro de búsqueda
- Esto filtrará la tabla de movimientos mostrando solo los del disfraz escaneado

### Archivos a modificar
- `src/components/inventory/InventoryList.tsx`
- `src/pages/Movimientos.tsx`

No se requieren cambios en base de datos ni en Trazabilidad (ya funciona).

