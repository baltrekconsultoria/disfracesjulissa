# Plan: Detalle al tocar imagen + visualización móvil en Inventario

## Cambios

### 1. Click en la imagen → abre Detalle del disfraz
Archivo: `src/components/inventory/InventoryList.tsx`

- Cambiar el `onClick` de la miniatura (y del placeholder sin imagen) para ejecutar `setDetailDisfraz(d)` en lugar de `setPreviewImage(...)`.
- Mantener `cursor-pointer`, `e.stopPropagation()` y actualizar `title="Ver detalle"`.
- **Conservar el lightbox**: el estado `previewImage` y su `Dialog` permanecen; se accede desde un botón "Ampliar foto" dentro de `DisfrazDetail` (ver punto 3).

### 2. Mejoras responsive del listado
Archivo: `src/components/inventory/InventoryList.tsx`

- Acciones siempre visibles en móvil/tablet, hover-only en desktop:
  `opacity-100 md:opacity-0 md:group-hover:opacity-100`
- Tap targets más grandes en móvil: botones de acción
  `h-9 w-9 md:h-7 md:w-7` (íconos `h-4 w-4 md:h-3.5 md:w-3.5`).
- Sin cambios de layout en desktop/tablet ≥ md: la tabla y el hover se mantienen idénticos.

### 3. DisfrazDetail: botón flotante "Editar" + acceso al lightbox
Archivo: `src/components/inventory/DisfrazDetail.tsx`

- Agregar dos props opcionales: `onEdit?: () => void` y `onAmpliarFoto?: () => void`.
- **Botón flotante "Editar"** (FAB) visible solo en móvil (`md:hidden`), posicionado `fixed bottom-4 right-4` dentro del dialog, redondo, icono `Pencil`, respeta `canWrite` (se renderiza solo si `onEdit` viene definido).
- **Botón "Ampliar foto"** sobre la imagen principal del detalle (icono `Maximize2`), llama a `onAmpliarFoto` que dispara `setPreviewImage(...)` en `InventoryList`. Visible en todos los tamaños.
- Asegurar contenedor del Dialog con `max-w-[95vw] sm:max-w-2xl max-h-[90vh] overflow-y-auto` para no romper la vista actual en tablet/desktop (revisar valores existentes; solo ajustar si rompen en 360px).

### 4. Cableado en InventoryList
- Al renderizar `<DisfrazDetail ... />` pasar:
  - `onEdit={canWrite ? () => { handleEdit(detailDisfraz); setDetailDisfraz(null); } : undefined}`
  - `onAmpliarFoto={() => setPreviewImage({ url, sku, nombre })}` (solo si hay `imagen_url`).

## Garantía de no-regresión visual

- Todos los cambios responsive usan breakpoints (`md:`) → desktop y tablet ≥768px quedan idénticos al estado actual.
- El FAB de Editar usa `md:hidden`, invisible en tablet/laptop.
- El lightbox sigue funcionando igual; solo cambia su disparador (ahora desde el detalle, no desde la miniatura).

Con tu OK, implemento.
