# Plan: Carpetas de Drive fijas + extensibles

## Objetivo
Evitar pegar manualmente los 2 enlaces de Drive cada vez que se sincroniza. Quedan precargados, y se pueden añadir/quitar carpetas extra puntualmente.

## Enfoque
Guardar los enlaces fijos en la base de datos (no hardcodeados), para que el admin pueda editarlos sin tocar código. El diálogo los precarga automáticamente al abrirse, y el usuario puede sumar enlaces adicionales en el textarea como hoy.

## Cambios

### 1. Base de datos (migración)
Crear tabla `drive_folders_default`:
- `id`, `url` (text, único), `label` (text, opcional), `orden` (int), `activo` (bool), `created_at`, `updated_at`
- RLS: lectura para todos los autenticados; insert/update/delete solo admin
- GRANTs estándar (authenticated + service_role)
- Seed con los 2 enlaces actuales que ya usa el equipo

### 2. UI — `SyncDriveDialog.tsx`
- Al abrir el diálogo, cargar las carpetas activas de `drive_folders_default` y precargarlas en el textarea
- Mostrar arriba una pequeña lista con chips "Carpetas predeterminadas" (las del admin), con checkbox para incluir/excluir cada una
- El textarea queda solo para enlaces adicionales/extra
- Al hacer "Analizar", combina: carpetas predeterminadas marcadas + las del textarea

### 3. UI — gestión (admin)
Pequeño botón "Gestionar carpetas predeterminadas" dentro del mismo diálogo, visible solo para admin. Abre un sub-panel para:
- Añadir nueva carpeta (URL + label)
- Editar/desactivar/eliminar
- Reordenar (opcional)

Así no se necesita una página nueva.

## Fuera de alcance
- No se cambia la lógica del edge function `drive-sync-fotos` (sigue recibiendo `folderUrls` como array)
- No se toca el matching ni el procesamiento por lotes

## Detalles técnicos
- Tabla `drive_folders_default` en `public` con RLS por `has_role(auth.uid(),'admin')` para escritura y `true` para lectura autenticada
- Hook nuevo `useDriveFolders()` (React Query) para list/insert/update/delete
- En `SyncDriveDialog`, estado: `defaultFolders[]` + `selectedDefaults: Set<id>` + `extraText` (textarea). `parseUrls()` devuelve el merge

¿Procedo con esta estructura? Si prefieres los enlaces hardcodeados en el código (más simple pero requiere redeploy para cambiarlos), dímelo y simplifico.
