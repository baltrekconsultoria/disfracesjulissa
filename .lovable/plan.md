## Por qué demora (y se queda colgado)

La función `drive-sync-fotos` está procesando los 586 archivos en **una sola invocación** que corre en background con `EdgeRuntime.waitUntil`. Los edge functions de Lovable Cloud tienen un límite estricto de **CPU time** (no de wall-clock). Descargar de Drive + subir a Storage + insertar en DB para cientos de archivos supera ese límite y el runtime mata el worker.

Evidencia en los logs de la función:
```
"CPU Time exceeded"   level: error
```
Y por eso el progreso se quedó en 110/586: el worker murió y el `drive_sync_jobs` ya no se actualiza más, aunque el diálogo siga diciendo "continúa en segundo plano".

Concurrencia=4 ayuda al wall-clock pero **empeora el consumo de CPU por invocación**, acelerando que se golpee el límite.

## Plan: importación por lotes reanudable

Reescribir el flujo de `import` para que **cada invocación procese un lote pequeño** (p. ej. 25 archivos) y el cliente vuelva a invocar la función hasta que el job termine. Así ninguna invocación se acerca al límite de CPU y el progreso es real.

### Cambios

**1. Tabla `drive_sync_jobs` (migración)**
- Añadir columna `pending_files jsonb` (array de `{id, name, disfrazId, sku}` pendientes de importar).
- Al crear el job en el primer `import`, se llena con todos los matches y se vacía a medida que se procesan.

**2. Edge function `drive-sync-fotos`**
- `action: "import"` (primera llamada): hace el `analyze`, guarda `pending_files` en el job y procesa el **primer lote** (25 archivos, concurrencia 3). Devuelve `{ done: false, remaining: N }`.
- `action: "import_next"` (nueva): lee `pending_files` del job, procesa el siguiente lote, actualiza el job. Devuelve `{ done, remaining }`.
- Quitar `EdgeRuntime.waitUntil` — todo síncrono dentro del lote.
- Mantener `analyze` igual.

**3. Cliente `SyncDriveDialog.tsx`**
- Tras iniciar el import, en lugar de solo hacer polling de la tabla, llamar `import_next` en bucle hasta `done: true`.
- El polling de la tabla `drive_sync_jobs` sigue para mostrar progreso en tiempo real.
- Si el usuario cierra el diálogo, mostrar aviso de que debe dejarlo abierto para continuar (o reabrirlo retoma desde `pending_files`).

### Detalles técnicos

```text
LOTE = 25 archivos por invocación
CONCURRENCIA = 3 descargas/subidas en paralelo dentro del lote
```

Esto deja cada invocación muy por debajo del límite de CPU. 586 archivos ≈ 24 invocaciones de ~10–20 s cada una.

### Para el job actual atascado en 110/586

Una vez aplicado el cambio: cerrar el diálogo, marcar el job actual como `failed` (o dejarlo) y volver a ejecutar **Sincronizar Drive** con las mismas carpetas. La lógica `has_photo` saltará los 110 ya importados, así que solo procesará los ~476 restantes.

### Fuera de alcance
- No se toca la lógica de matching (nombre exacto + SKU override).
- No se toca el almacenamiento ni la tabla `disfraz_fotos`.