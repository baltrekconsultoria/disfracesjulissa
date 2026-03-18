

## Plan: Scanner QR en Lavandería y Taller

Agregar un campo de búsqueda/escaneo QR en ambos módulos (Lavandería y Taller) que filtre la tabla para mostrar solo las órdenes del disfraz escaneado.

### Lógica

1. Nuevo state `scanFilter` (disfraz_id o `""`) en cada módulo
2. Input con placeholder "Escanear QR o buscar SKU..." al lado del filtro de estado, con botón "Limpiar" visible cuando hay filtro activo
3. Al presionar Enter:
   - Si es URL QR → extraer UUID con `extractDisfrazIdFromScan`
   - Si es texto → buscar por SKU en `disfraces` para obtener el `id`
   - Setear `scanFilter` con el `disfraz_id` encontrado
4. Pasar `scanFilter` como parámetro `disfrazId` a los hooks `useLavanderia` y `useTaller`

### Cambios en hooks

**`src/hooks/useLavanderia.ts`** — Agregar `disfrazId?: string` a `LavanderiaFetchParams`. Si presente, añadir `.eq("disfraz_id", disfrazId)` a la query.

**`src/hooks/useTaller.ts`** — Agregar `disfrazId?: string` a `TallerFetchParams`. Misma lógica.

### Cambios en páginas

**`src/pages/Lavanderia.tsx`** — Agregar Input de escaneo con la lógica de detección QR/SKU, state `scanFilter`, pasarlo al hook.

**`src/pages/Taller.tsx`** — Mismo patrón.

### Archivos a modificar
- `src/hooks/useLavanderia.ts`
- `src/hooks/useTaller.ts`
- `src/pages/Lavanderia.tsx`
- `src/pages/Taller.tsx`

