# Problema

Al cambiar el estado de un disfraz a **alquilado** desde el inventario (popover inline), aparece:

> "Error al actualizar: El disfraz no está disponible (estado actual: alquilado)"

## Causa raíz

Es un conflicto entre dos triggers de base de datos:

1. El usuario hace `UPDATE disfraces SET estado_alquiler = 'alquilado'`.
2. El trigger **`sync_disfraz_alquiler`** detecta el cambio y automáticamente hace `INSERT INTO alquileres` (cliente MOSTRADOR, estado activo).
3. Ese INSERT dispara el trigger **`fn_validate_alquiler_disponible`**, que lee la fila de `disfraces` — pero ya quedó como `alquilado` por el paso 1 — y rechaza:  
   `estado_alquiler NOT IN ('disponible','nuevo')` ⇒ excepción.

Por eso DJ-000187 (estaba en **reservado**) y cualquier otro disfraz no puede pasar a `alquilado` desde el inventario. Lo mismo ocurriría desde `disponible` cuando ya hay reservas previas, etc.

# Solución

Ajustar `fn_validate_alquiler_disponible` para que **omita la validación cuando el alquiler está siendo creado automáticamente por el trigger de sincronización**. La forma robusta es:

- Si la fila de `disfraces` ya está en `alquilado` **y no existe otro alquiler activo/reservado para ese disfraz**, permitir el INSERT (es exactamente el alquiler que el trigger está creando para reflejar el cambio manual).
- En cualquier otro caso, mantener la validación actual (`activo = true`, `estado_alquiler IN ('disponible','nuevo')`, regla de `requiere_traslado`).

## Cambio técnico (una sola migración)

Recrear `fn_validate_alquiler_disponible` con esta lógica adicional al inicio:

```sql
-- Bypass: alquiler auto-creado por sync_disfraz_alquiler
IF v_disfraz.estado_alquiler = 'alquilado'
   AND NOT EXISTS (
     SELECT 1 FROM public.alquileres
     WHERE disfraz_id = NEW.disfraz_id
       AND estado IN ('activo','reservado')
   )
THEN
  RETURN NEW;
END IF;
```

Se mantiene el resto del cuerpo igual (chequeo de `activo`, estados permitidos, regla de traslado).

## Fuera de alcance

- No se tocan `sync_disfraz_alquiler`, `sync_alquiler_to_disfraz`, ni el flujo del wizard de alquileres.
- No se modifican políticas RLS ni la UI.

# Verificación esperada

- DJ-000187 (Reservado) → Alquilado ✅ se crea alquiler con CLIENTE MOSTRADOR.
- DJ-000186 (Disponible) → Alquilado ✅ igual.
- Crear alquiler manual sobre un disfraz `de_baja` / `perdido` → sigue fallando con el mensaje correcto.
- Crear alquiler con `requiere_traslado=true` y estado distinto de `reservado` → sigue fallando.
