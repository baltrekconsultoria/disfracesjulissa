

## Plan: Optimizar vista de lista "Agregar Pieza" para todos los dispositivos

### Problema
La lista desplegable de piezas predefinidas se muestra en una sola columna estrecha (w-48 = 192px), lo que genera una lista larga con scroll innecesario, especialmente problemático en pantallas grandes donde hay espacio disponible.

### Cambios

**`src/components/inventory/alta/PiezasBuilder.tsx`** (líneas 139-150)
- Cambiar el `PopoverContent` de `w-48` a un ancho responsive más amplio (`w-[280px] sm:w-[360px]`)
- Convertir la lista de una sola columna a un **grid de 2 columnas en móvil y 3 columnas en sm+**
- Agregar `max-h-[60vh] overflow-y-auto` para que en móviles muy pequeños tenga scroll controlado
- Cada botón de pieza tendrá padding más compacto y centrado para mejor aprovechamiento del espacio

```
grid grid-cols-2 sm:grid-cols-3 gap-0.5
```

Resultado: en PC/laptop se ven 3 columnas, en tablet/móvil 2 columnas, todo visible sin scroll excesivo.

### Archivo a modificar
- `src/components/inventory/alta/PiezasBuilder.tsx`

