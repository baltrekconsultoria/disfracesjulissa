

## Diagnóstico

Cuando el usuario cambia la "Condición general" a **Dañado** en el paso 4 del wizard, el `estado_alquiler` no se actualiza automáticamente. El `handleSubmit` envía ambos campos tal cual están en el formulario, sin lógica de vinculación entre condición y estado de alquiler.

## Plan

### Lógica automática: Condición → Estado de Alquiler

Agregar lógica en `DisfrazForm.tsx` para que al cambiar `condicion_general`, se actualice automáticamente `estado_alquiler`:

- **Dañado** → `estado_alquiler = "observado"`
- **Desgastado** → `estado_alquiler = "observado"`
- **Nuevo / Bueno** → no cambiar automáticamente (el usuario decide)

Implementar esto en la función `set()` del formulario: cuando `key === "condicion_general"` y el valor es `"dañado"` o `"desgastado"`, setear también `estado_alquiler` a `"observado"`.

Además, aplicar la misma lógica en `handleSubmit` como respaldo: si `condicion_general` es `"dañado"` o `"desgastado"` y el usuario no cambió manualmente el estado, forzar `estado_alquiler = "observado"`.

### Archivos a modificar
- `src/components/inventory/DisfrazForm.tsx` — agregar lógica en `set()` para vincular condición con estado de alquiler

