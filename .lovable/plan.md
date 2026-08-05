# Miniaturas del inventario: carga instantánea

## Por qué demoran

Las fotos guardadas son PNG originales de la sincronización con Drive: pesan **1.4 MB en promedio** (hasta 8.8 MB) y hay 996 en la base. La tabla de Inventario muestra esas mismas imágenes a 32-40 px, pero el navegador descarga el archivo completo. Con 25 filas por página eso son ~35 MB por filtro, por eso las miniaturas van apareciendo una por una.

Medición real sobre una foto del catálogo:

```text
original (object/public)          2.55 MB
miniatura 80x80 calidad 50        0.008 MB   (~300x menos)
```

## Qué se va a cambiar

1. **Servir miniaturas, no originales.** Las celdas de la tabla pedirán una versión redimensionada de 80x80 al servidor de imágenes del backend en lugar del PNG completo. La galería y el detalle usarán una versión media (~800 px), y solo el visor "ampliar foto" descargará el original.
2. **Reserva de espacio y carga suave.** Cada miniatura tendrá tamaño fijo con fondo gris y transición al aparecer, para que la lista no parpadee ni salte mientras cargan.
3. **Las primeras filas cargan primero.** Las imágenes visibles al abrir la página se piden de inmediato (`loading="eager"` + `fetchpriority`) y el resto sigue en carga diferida.
4. **Sin cambios en los datos.** No se tocan los archivos ya subidos ni la base; es solo la URL con la que se piden.

## Detalle técnico

- Nuevo helper `src/lib/imageUrl.ts`:
  - `thumbUrl(url, size)` → si la URL es de `/storage/v1/object/public/`, la reescribe a `/storage/v1/render/image/public/` con `?width=<size>&height=<size>&resize=cover&quality=50`; si no coincide (URL externa), devuelve la original tal cual.
  - `resizedUrl(url, width, quality)` para vistas medias (galería/detalle) con `resize=contain`.
- `InventoryList.tsx`: la celda de thumbnail usa `thumbUrl(d.imagen_url, 80)`, con `width/height` explícitos, `decoding="async"`, `loading` eager para los primeros ~8 índices y lazy para el resto, y clase de fade-in al `onLoad`.
- `DisfrazDetail.tsx` / `DisfrazGallery.tsx`: usan `resizedUrl(url, 800)`; el lightbox y "ampliar foto" siguen apuntando a `imagen_url` original.
- El endpoint de transformación ya está verificado como disponible en este proyecto (respondió 200 con 8 KB en la prueba).

## Opcional (no incluido salvo que lo pidas)

Recomprimir los PNG originales a WebP en storage mediante una función de backfill, para reducir también el peso del visor a pantalla completa y el costo de almacenamiento.
