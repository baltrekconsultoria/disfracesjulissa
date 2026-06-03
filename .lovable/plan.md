
## Decisiones confirmadas

- **Conector**: Google Drive de Lovable (OAuth de tu cuenta).
- **Match**: por **nombre del disfraz** (archivo sin extensión = `disfraces.nombre`, comparado en MAYÚSCULAS y sin espacios dobles).
- **Principal**: la foto importada se marca como **principal** si el disfraz aún no tiene foto.
- **Estructura**: **dos carpetas planas** (dos enlaces de Drive). El diálogo acepta uno o varios enlaces y los procesa en orden.
- **Una sola foto por disfraz**: si el disfraz ya tiene cualquier foto, se **omite** (no se sobrescribe ni se agregan secundarias).

## Manejo de duplicados de nombre

Como puede haber varios disfraces con el mismo nombre (distinta categoría/talla), si un archivo hace match con **más de un disfraz**, se marca como **ambiguo** y se omite. Aparecerá en el reporte CSV final para que decidas manualmente (o renombres el archivo agregando SKU, ej. `BRUJA VERDE [DJ-000458].jpg` — el parser detecta el SKU entre corchetes y prioriza ese match).

## Flujo del usuario

1. En **Inventario**, botón nuevo **"Sincronizar Google Drive"** (solo `inventario:write`).
2. Diálogo:
   - Textarea para pegar **uno o varios enlaces** de carpetas de Drive (uno por línea).
   - Botón **"Analizar"** → lista archivos, calcula matches/ambiguos/ya-con-foto/no-encontrados.
   - Tabla de previsualización con conteos y muestra de los primeros 20 archivos por categoría.
   - Botón **"Importar X disfraces"** → corre el job.
3. Progreso en vivo (X de Y) leyendo la tabla `drive_sync_jobs`.
4. Al terminar: resumen + descarga de CSV con los **no emparejados** y **ambiguos** para que renombres y vuelvas a correr.

## Entregables

1. **Conector Google Drive** habilitado (usaré `standard_connectors--connect` al implementar).
2. **Migración**: tabla `drive_sync_jobs` (id, user_id, status, total, processed, matched, skipped_ambiguous, skipped_has_photo, not_found, errors jsonb, log jsonb, created_at, finished_at) con RLS para `inventario:write` (solo ve sus propios jobs; admin ve todos).
3. **Edge function** `drive-sync-fotos`:
   - Input: `{ folderUrls: string[], jobId: string }`.
   - Por cada carpeta: lista archivos `image/*` paginando.
   - Por cada archivo:
     - Normaliza nombre (sin extensión, UPPERCASE, trim, colapsa espacios).
     - Si detecta `[DJ-XXXXXX]` → resuelve por SKU directo.
     - Si no, busca `disfraces` por nombre exacto normalizado y `activo = true`.
     - Si 0 matches → `not_found`. Si >1 → `skipped_ambiguous`.
     - Si el disfraz ya tiene fila en `disfraz_fotos` → `skipped_has_photo`.
     - Descarga (`?alt=media`), sube a bucket `disfraz-fotos` en `{sku}/drive-{driveFileId}.{ext}`, inserta `disfraz_fotos` con `origen='drive'`, `drive_file_id`, `es_principal=true`.
   - Actualiza `drive_sync_jobs` cada N archivos.
4. **Frontend** `SyncDriveDialog.tsx` + botón en `InventoryList.tsx`. Polling de `drive_sync_jobs` cada 2s mientras `status='running'`. Genera CSV en cliente al final.

## Detalles técnicos

- **Sin compresión adicional**: las fotos de Drive se suben tal cual (la compresión actual es para uploads manuales del navegador; en backend mantenemos el binario original para no perder calidad).
- **Idempotente**: si una corrida falla a la mitad, re-correrla salta los disfraces que ya tienen foto.
- **Performance**: procesado secuencial con concurrencia limitada (5 paralelos) para no saturar memoria de la edge function. Para 40k fotos, una corrida puede tomar varios minutos — por eso el job vive en DB y la UI hace polling.
- **Seguridad**: la edge function valida JWT, verifica `has_permission(user, 'inventario', 'write')` antes de iniciar, y solo el owner del job (o admin) puede leerlo.

## Lo que NO se cambia

- `DisfrazGallery`, `useDisfrazFotos`, bucket `disfraz-fotos`, ni el flujo manual de subida.
