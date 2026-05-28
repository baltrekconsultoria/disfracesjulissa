## Objetivo

El estado del disfraz debe cambiar a **"Alquilado"** únicamente cuando se imprime el contrato por primera vez (sea con o sin traslado). Hoy, el trigger de BD lo marca como `alquilado` apenas se crea la reserva, lo cual es prematuro.

## Comportamiento deseado

| Momento | Estado disfraz hoy | Estado disfraz deseado |
|---|---|---|
| Crear contrato directo (sin traslado) | alquilado (inmediato) | reservado |
| Crear reserva con traslado | alquilado (inmediato) | reservado |
| Traslado recepcionado | alquilado | reservado (no cambia) |
| **Imprimir contrato 1ra vez** | sin cambio | **alquilado** |
| Reimprimir / editar contrato | sin cambio | sin cambio |
| Devolución | disponible | disponible (igual) |

## Cambios

### 1. Migración de BD: ajustar trigger `sync_alquiler_to_disfraz`

Reemplazar la lógica que marca `alquilado` al crear/actualizar a `reservado` o `activo`. Nuevo comportamiento:

- **INSERT** alquiler con estado `reservado` o `activo` → poner disfraz en `reservado` (NO `alquilado`).
- **UPDATE** alquiler: cuando `contrato_generado_at` pasa de NULL → valor (primera impresión), marcar disfraz como `alquilado`.
- **UPDATE** de cierre (`devuelto`/`perdido`/`vencido`): sin cambios (libera a `disponible` si no hay otro activo).

Esto requiere que el valor `reservado` exista en el enum `disfraz_estado_alquiler`. Si no existe, agregarlo previamente (`ALTER TYPE ... ADD VALUE 'reservado'`).

También ajustar `fn_validate_alquiler_disponible` para aceptar `reservado` como estado permitido al insertar un nuevo alquiler del mismo disfraz solo en el bypass de auto-sync (mantener el resto de validaciones).

### 2. `src/hooks/useAlquileres.ts` — `useCreateAlquiler`

- Para contratos **sin traslado** (directos): ya NO sellar `contrato_generado_at` en la creación. El alquiler nace en `activo` pero sin contrato impreso. El cambio a `alquilado` ocurrirá al imprimir.
- Para contratos **con traslado**: sigue naciendo en `reservado`, sin `contrato_generado_at` (como hoy).
- Invalidar `disfraces` y `disfraz` en `onSuccess` (ya lo hace).

### 3. `src/hooks/useAlquileres.ts` — `useGenerarContrato`

Tras el `update` que sella `contrato_generado_at` (cuando `!keep_timestamp`), invalidar `disfraces` y `disfraz`. El trigger de BD hará la transición a `alquilado` automáticamente.

### 4. UI: `src/pages/Alquileres.tsx` y `AlquilerDetailDialog`

- Mostrar badge **"Pendiente de generar contrato"** también para alquileres directos (sin traslado) que aún no tengan `contrato_generado_at`, no solo los de traslado recepcionado.
- El botón principal del detalle pasa a **"Imprimir contrato"** (abre wizard finalize) hasta que se selle; luego cambia a "Editar contrato" / "Reimprimir" como hoy.

## Notas técnicas

- El enum `disfraz_estado_alquiler` ya incluye estados como `disponible`, `nuevo`, `alquilado`. Hay que verificar/agregar `reservado`.
- El badge de estado del disfraz en Inventario seguirá funcionando con el mapeo de colores existente (memory `style/status-visual-semantics`).
- Los alquileres ya creados (000168, 000174) quedarán como están; el cambio aplica a nuevos contratos. Opcionalmente se puede correr un backfill que: si `contrato_generado_at IS NOT NULL` y disfraz no está `alquilado`, marcarlo `alquilado`.

## Archivos a tocar

- migración SQL (enum + 2 triggers)
- `src/hooks/useAlquileres.ts`
- `src/pages/Alquileres.tsx`
- `src/components/alquileres/AlquilerDetailDialog.tsx`
