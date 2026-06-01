
# Fotos HD en Inventario con sincronización automática desde Google Drive

## Diagnóstico

Hoy `disfraces.imagen_url` es un único campo texto, los modales muestran la foto recortada a 192 px de alto y muchos disfraces aparecen como "Sin imagen". En el Drive (`Vestuarios → Fotos_Editadas`) las fotos están organizadas **por nombre del disfraz**, no por SKU, con PNG de fondo transparente y a veces variantes por talla (`Ranma talla M.png`, `Ranma talla L.png`, `Naruto niño talla...`).

Punto clave: una sola foto representa al **modelo de disfraz** (ej. "Naruto talla M"), no a cada unidad física. Hay ~40k unidades pero muchas comparten modelo, así que la foto se debe asignar por `(nombre, talla)` y se hereda a todas las unidades de ese modelo. Eso evita duplicar trabajo y costo de storage.

## Lo que vas a obtener

1. **Visor HD en el modal de Inventario**: imagen grande con zoom, soporte para PNG transparente sobre fondo cuadriculado, lazy-load y carga progresiva.
2. **Galería de hasta 6 fotos** por disfraz (principal + secundarias), con miniaturas y modal full-screen.
3. **Botón "Subir foto"** funcional en el modal y en el wizard de edición — sube directo al storage del sistema, no depende del Drive.
4. **Sincronización automática con Google Drive** que recorre la carpeta `Fotos_Editadas`, hace match por nombre/talla y rellena las fotos faltantes sin tocar las que ya subiste manualmente.

## Cómo se va a ver

```text
┌──────────────────────────────────────────────┐
│  [Foto principal HD 1:1, fondo cuadriculado] │  ← clic = full-screen + zoom
│  ───────────────────────────────────────     │
│  [thumb1] [thumb2] [thumb3] [+ Subir foto]   │  ← galería
└──────────────────────────────────────────────┘
   Origen: Drive · Sincronizada hace 2h
```

## Plan por fases

### Fase 1 — Visualización HD (sin tocar el Drive)

- Reemplazar el bloque actual de imagen en `DisfrazDetail.tsx` por un **viewer cuadrado** (1:1 o 4:5), fondo cuadriculado para PNG transparente, `object-contain` en vez de `object-cover` para no recortar disfraces.
- Clic en la imagen abre un **modal full-screen** con zoom (pinch en tablet, scroll en desktop).
- Soporte de **galería**: array de fotos, miniaturas debajo, navegación con teclado/flechas.
- Cambiar `imagen_url` por una colección: nueva tabla `disfraz_fotos (id, disfraz_id, url, orden, es_principal, origen 'manual'|'drive', drive_file_id, created_at)`. Migración crea la tabla y rellena con el `imagen_url` existente como foto principal manual.
- Mantener `imagen_url` como columna calculada/legacy para no romper Alquileres, Traslados ni Recepción.

### Fase 2 — Subir fotos manual

- Botón "Subir foto" en el modal y en Paso 4 del wizard.
- Usa el storage de Lovable Cloud, bucket público `disfraz-fotos`, carpeta por SKU.
- Compresión cliente: redimensiona a máx 2000 px lado largo, WebP calidad 85 para que pese ~200-400 KB sin perder HD.
- Permite drag-and-drop y selección múltiple, reordenar miniaturas, marcar principal y eliminar.
- RLS: lectura pública, escritura sólo usuarios con permiso `inventario:editar`.

### Fase 3 — Sincronización Google Drive

- Conectar el **Connector de Google Drive** (OAuth con tu cuenta, lectura sobre la carpeta `Fotos_Editadas`).
- Edge Function `sync-drive-fotos` que:
  1. Lista archivos de la carpeta (con `pageToken`, soporta los miles que vayas subiendo).
  2. **Normaliza el nombre**: quita extensión, mayúsculas, quita acentos, detecta sufijo `talla X|S|M|L|XL`, detecta numeración `2`, `3` para fotos secundarias del mismo modelo.
  3. **Matchea contra Inventario** por `(nombre normalizado, talla)`. Si hay match único → asigna a **todas** las unidades de ese modelo. Si hay ambigüedad → la deja en una cola de "Por revisar" que verás en una pestaña dentro de Inventario.
  4. Descarga el archivo, lo guarda en el bucket `disfraz-fotos/_drive/<drive_file_id>.png` y registra en `disfraz_fotos` con `origen='drive'` y `drive_file_id` para evitar duplicados en próximas corridas.
  5. **No pisa fotos manuales**: si ya hay una `es_principal` manual, la del Drive entra como secundaria.
- **Frecuencia**: cron cada noche a las 2 a.m. + botón "Sincronizar ahora" en Inventario (solo Admin) para corridas manuales después de cargar fotos nuevas al Drive.
- Tabla `drive_sync_log` con fecha, cantidad procesada, asignadas, ambiguas y errores, visible en un panel pequeño.

### Fase 4 — Pantalla "Por revisar"

- Pestaña dentro de Inventario con las fotos del Drive que no encontraron match único.
- Para cada foto: muestra la imagen + lista de disfraces candidatos + buscador. Un clic asigna y la saca de la cola.

## Detalles técnicos

- **DB**: nueva tabla `disfraz_fotos` con GRANTs estándar + RLS (`SELECT` público, `INSERT/UPDATE/DELETE` por permiso). Tabla `drive_sync_log`. Índices: `(disfraz_id, orden)`, `drive_file_id UNIQUE`.
- **Storage**: bucket público `disfraz-fotos` con políticas de escritura por rol.
- **Edge Functions**: `sync-drive-fotos` (cron + manual), `upload-disfraz-foto` para procesar compresión/validación opcional.
- **Connector**: Google Drive (lectura) — se enlaza en el momento que aceptes el OAuth con la cuenta que tiene la carpeta.
- **Frontend**: nuevo componente `DisfrazGallery` reutilizable en `DisfrazDetail`, `DisfrazPicker` (Alquileres) y `TrasladoDetailDialog`, para que la foto HD aparezca en todo el ecosistema.
- **Performance**: lazy-load con `loading="lazy"`, `srcset` con 3 tamaños (thumb 200px, medium 600px, full 2000px) generados al subir.

## Confirmaciones que necesito antes de construir

1. **Acceso al Drive**: ¿conectamos el Connector de Google Drive con tu cuenta (la que tiene `Vestuarios/Fotos_Editadas`)? Te aparecerá el botón de OAuth cuando inicie la Fase 3.
2. **Carpeta exacta**: ¿sincronizamos solo `Vestuarios/Fotos_Editadas` o también otras carpetas (Accesorios, Cabezones, etc.)? Si son varias, dime los nombres.
3. **Convención de talla en el nombre**: confirmo que la regla es `Nombre talla X.png` y para extras `Nombre 2.png`. Si tienes otros patrones (ej. `Nombre-niño-M.png`) dímelos para incluirlos en el parser.

Con eso confirmado avanzo Fase 1 → 2 → 3 → 4 en orden, así ya ves resultados visibles desde el primer paso sin esperar a tener el Drive listo.
