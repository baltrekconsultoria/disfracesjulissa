## Plan: permitir alquilar disfraces en estado `nuevo`

### Problema
DJ-000604 tiene `estado_alquiler = 'nuevo'` y el wizard de alquiler solo lista los `disponible`, por eso no aparece.

### Cambios

**1. `src/components/alquileres/DisfrazPicker.tsx`**
- Cambiar el filtro `.eq("estado_alquiler", "disponible")` por `.in("estado_alquiler", ["disponible", "nuevo"])`.
- Mostrar un pequeño badge "Nuevo" cuando el disfraz venga en ese estado, para que el operador lo identifique.

**2. Validación en BD — `fn_validate_alquiler_disponible`**
- Hoy lanza excepción si `estado_alquiler <> 'disponible'`. Actualizar para aceptar también `'nuevo'`:
  `IF v_disfraz.estado_alquiler NOT IN ('disponible','nuevo') THEN RAISE …`
- Sin este cambio el insert fallaría aunque el picker lo muestre.

**3. Memoria del proyecto**
- Actualizar `mem://business-rules/costume-lifecycle` para reflejar que un disfraz `nuevo` puede alquilarse directamente sin pasar obligatoriamente por Lavandería/Inspección.

### Fuera de alcance
No se toca el trigger `sync_alquiler_to_disfraz` (ya pone el disfraz en `alquilado` al crear el contrato, así que el ciclo posterior sigue funcionando: al devolver pasará por Recepción → Lavandería → Disponible).
