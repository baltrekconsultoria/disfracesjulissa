## Objetivo

Simplificar el diálogo "Sincronizar fotos Drive" del módulo Inventario: menos clics, nombres de botones claros, y mostrar la fecha de la última sincronización.

## Problemas actuales

1. Flujo de 2 pasos obligatorio: el usuario debe hacer clic en **Analizar**, esperar, leer un resumen y luego hacer clic en **Importar**. Para el caso común (carpetas predeterminadas, todo confiado al sistema) son demasiados clics.
2. Nombres ambiguos en los botones:
   - "Analizar" → no comunica que solo es una previsualización.
   - "Importar" → suena destructivo.
   - "Re-analizar" → confunde con "reintentar".
   - "Reintentar coincidencias (re-escanear contra inventario actual)" → texto largo y técnico.
3. No se muestra **cuándo fue la última sincronización exitosa**, así que el usuario no sabe si vale la pena volver a correrla.
4. El texto de la descripción es largo y técnico.

## Cambios propuestos (solo `src/components/inventory/SyncDriveDialog.tsx`)

### 1. Mostrar última sincronización

Al abrir el diálogo, consultar la última fila de `drive_sync_jobs` con `status = 'done'` del usuario actual:

```text
SELECT finished_at, matched, total
FROM drive_sync_jobs
WHERE status = 'done'
ORDER BY finished_at DESC
LIMIT 1
```

Renderizar en la parte superior del paso inicial:

```text
Última sincronización: hace 2 horas — 142 fotos importadas
```

Formato relativo ("hace X minutos / horas / días") con `date-fns` (ya está en el proyecto). Si nunca se sincronizó: "Aún no has sincronizado".

### 2. Acción primaria de un solo clic: "Sincronizar ahora"

Reemplazar el flujo Analizar → revisar → Importar por un botón único **"Sincronizar ahora"** que:

1. Llama internamente a `analyze` (silencioso, con spinner).
2. Si `to_import > 0` y `needs_review === 0` y `not_found === 0` → continúa directo a `import` sin pedir confirmación.
3. Si hay `needs_review > 0` o `not_found > 0` → muestra el resumen + un botón **"Continuar e importar"** para que el usuario decida.
4. Si `to_import === 0` y no hay nada que revisar → toast "Todo está al día" y cierra el flujo.

Mantener un enlace secundario **"Solo analizar (vista previa)"** para usuarios que prefieren ver antes de importar — es el flujo actual conservado para casos especiales.

### 3. Renombrar botones a lenguaje claro

| Antes | Después |
|---|---|
| `Analizar` | `Sincronizar ahora` (acción primaria) |
| `Re-analizar` | `Volver a analizar` |
| `Importar` | `Continuar e importar` (cuando hay revisión pendiente) |
| `Reintentar coincidencias (re-escanear contra inventario actual)` | `Volver a buscar coincidencias` |
| `Asignar` | `Confirmar` |
| Botón `X` (sin tooltip) | `Descartar` (con tooltip "No subir esta foto") |
| `Cerrar (continúa en segundo plano)` | `Cerrar (sigue en segundo plano)` |

### 4. Descripción del diálogo más corta

Reemplazar la descripción técnica por:

```text
Importa fotos desde Google Drive y las asigna automáticamente
a cada disfraz por nombre y talla.
```

### 5. Microcopy de los Stats

Mantener los chips, pero los nombres ya son cortos. Solo cambiar:
- `Auto-importar` → `Listas para subir`
- `A revisar` → `Por confirmar`
- `Sin match` → `No encontradas`

## Lo que NO cambia

- Lógica del edge function `drive-sync-fotos` (sin tocar backend).
- Estructura de `drive_sync_jobs`, índices ni RLS.
- Vista de gestión de carpetas predeterminadas.
- Flujo de resolución manual (panel de revisión).

## Archivos afectados

- `src/components/inventory/SyncDriveDialog.tsx` (única edición).

## Verificación

1. Abrir Inventario → Sincronizar fotos Drive: debe aparecer "Última sincronización: …".
2. Clic en **Sincronizar ahora** con carpetas limpias → debe ir directo a importar sin pasos intermedios.
3. Si hay archivos por revisar → debe mostrar el resumen y pedir confirmación con **Continuar e importar**.
4. **Solo analizar** sigue mostrando el flujo de vista previa.
