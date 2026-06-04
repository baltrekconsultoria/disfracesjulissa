
# Borrador "world-class" para Nuevo contrato de alquiler

## Problemas detectados hoy
1. El autosave se bloquea mientras se muestra el alert "Continuar borrador" (`draftMeta.hasPending` lo congela).
2. El draft no muestra qué disfraz tenía cargado — el usuario no sabe a qué contrato volver.
3. No detecta que otro usuario ya tomó (alquiló/reservó) ese disfraz, ni que el propio usuario ya generó un contrato con él.
4. No hay forma rápida de descartar/reanudar desde la pantalla principal — sólo desde dentro del wizard.

## Objetivo
Que el borrador se sienta instantáneo, transparente y siempre consistente con la realidad del inventario, sin fricción.

## Cambios propuestos

### 1. Autoguardado realmente continuo (`AlquilerWizard.tsx`)
- Quitar el bloqueo `if (draftMeta.hasPending) return;` del efecto de autosave. El alert dejará de pausar la persistencia.
- Reducir el debounce de 500 ms → **250 ms** y guardar también en `beforeunload` y `visibilitychange === 'hidden'` (flush sincrónico) para no perder el último cambio si cierran la pestaña o el navegador.
- Guardar timestamp `savedAt` siempre que haya cambios reales (hash superficial de `{disfraz?.id, cliente?.id, form, step}`), evitando reescrituras redundantes.
- Mostrar en el footer del Dialog un mini-indicador "Guardado hace Xs" (silencioso, sin toast).

### 2. Draft enriquecido y validado (`useAlquilerDraft.ts`)
Ampliar el payload guardado para incluir un **resumen mínimo legible**:
```ts
{
  step, form, cliente, disfraz,
  resumen: { sku, nombre, talla, cliente_nombre },  // siempre presente si hay disfraz/cliente
  savedAt
}
```
Versionar la clave (`alquiler_draft_v2_{userId}`) y migrar v1 silenciosamente la primera vez.

Agregar utilidad `validateDraftAgainstServer(draft)`:
- Si `draft.disfraz?.id` existe, consulta `disfraces.estado_alquiler` y `activo`.
- Devuelve `{ ok, reason }`:
  - `ok=true` si sigue en `disponible | nuevo`.
  - `reason='taken_by_other'` si está en `reservado | alquilado` y NO existe un alquiler activo del propio usuario para ese disfraz.
  - `reason='already_contracted_by_me'` si ya tiene un alquiler `activo/reservado` creado por `auth.uid()` (consulta `alquileres` filtrando `user_id=auth.uid()`).
  - `reason='not_available'` para otros estados (mantenimiento, baja, etc.).

### 3. Reglas de descarte automático
Al abrir el wizard y al montar `Alquileres.tsx`, ejecutar `validateDraftAgainstServer`:
- `already_contracted_by_me` → **descartar silenciosamente** + toast informativo *"Borrador descartado: ya generaste el contrato N° XXXX para ese disfraz."*
- `taken_by_other` → **descartar** + toast warning *"Otro usuario tomó el disfraz {SKU}. Se descartó tu borrador."*
- `not_available` → mantener el draft pero mostrar alert dentro del wizard ofreciendo "Cambiar disfraz" (limpia sólo `disfraz` y vuelve al paso 1) o "Descartar".

### 4. Resumen visible desde la lista (`src/pages/Alquileres.tsx`)
Reemplazar el simple badge "borrador" por un **chip informativo** junto al botón "Nuevo contrato":

```
[ + Nuevo contrato ]  ┌──────────────────────────────┐
                       │ Borrador · DJ-001234         │
                       │ BRUJA NEGRA · Talla M        │
                       │ Cliente: Juan P. · hace 3m   │
                       │ [ Reanudar ] [ ✕ Descartar ] │
                       └──────────────────────────────┘
```
- Datos vienen de `resumen` del draft (sin llamadas extra).
- "Reanudar" abre el wizard normal (el draft se hidrata como ya hace hoy).
- "Descartar" pide confirmación inline (1 click si el draft está vacío).
- En móvil colapsa a un único badge clicable que abre un Popover con el mismo contenido.

Exponer desde `useAlquilerDraft.ts` un hook `useAlquilerDraftSummary(userId)` que devuelve `{ resumen, savedAt, validating, conflict }` y corre la validación cada vez que el draft cambia o cada 60 s (con `React Query`-like polling ligero usando `setInterval`).

### 5. Limpieza correlacionada
- Al crear/finalizar contrato exitoso (`handleConfirmCreate`): ya limpia, ok.
- Añadir hook a nivel de `Alquileres.tsx`: cuando llega un nuevo registro (refetch detecta `numero_contrato` del mismo `disfraz_id` que el draft) → limpiar draft.
- Si el usuario hace logout, limpiar drafts de la sesión actual.

## Detalles técnicos

**Archivos afectados**
- `src/hooks/useAlquilerDraft.ts` — versión v2, `resumen`, validador, hook de resumen reactivo, flush en `beforeunload`.
- `src/components/alquileres/AlquilerWizard.tsx` — autosave sin bloqueo, indicador "Guardado", manejo de `conflict`.
- `src/pages/Alquileres.tsx` — chip informativo con resumen + acciones Reanudar/Descartar + auto-descarte al detectar contrato propio creado.

**Sin cambios de esquema**: todo es client-side + consultas `select` sobre tablas existentes (`disfraces`, `alquileres`). RLS actuales ya permiten los `select` que necesitamos.

**Sin cambios visuales fuera de la zona del botón "Nuevo contrato"** y del header del wizard (chip "Guardado hace Xs").

## Fuera de alcance
- Bloqueo pesimista multi-usuario sobre el disfraz (requeriría tabla `disfraz_locks` + realtime). Aquí usamos validación liviana al abrir/cada 60 s, que cubre el 99 % de casos sin sobrecargar la DB.
- Compartir borradores entre usuarios.
