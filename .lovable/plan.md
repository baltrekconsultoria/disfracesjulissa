

## Detalle de qué pasó con DJ-000417

### Línea de tiempo real (reconstruida desde el audit_log)

```text
30/03  CREATE disfraz  → estado_alquiler: disponible
01/04  UPDATE disfraz  → disponible → reservado
08/04  UPDATE disfraz  → reservado  → alquilado
08/04  CREATE alquiler → estado: activo  (creado por el trigger sync_disfraz_alquiler ✅)
11/04  UPDATE alquiler → activo → devuelto   ❌ AQUÍ ESTÁ EL PROBLEMA
       (el disfraz NO se actualizó: sigue en "alquilado")
```

### Estado actual en BD

- `disfraces.estado_alquiler` = **alquilado** (desde 08/04, sin cambios)
- `alquileres` (único registro) = **devuelto** desde el 11/04
- Trigger `trg_sync_disfraz_alquiler` está habilitado y funcionando

### Qué se está ejecutando mal

El trigger `sync_disfraz_alquiler` es **unidireccional**: solo se dispara cuando cambia `disfraces.estado_alquiler`. **No reacciona** cuando se actualiza directamente la tabla `alquileres`.

El 11/04 alguien (o algún flujo) marcó el alquiler como "devuelto" directamente en la tabla `alquileres` —**sin pasar por el módulo de Recepción**, porque Recepción usa `useDevolucionAlquiler` que además genera movimiento de entrada, orden de lavandería, etc., y nada de eso ocurrió (no hay registros relacionados en el audit). Probablemente fue:
- una edición manual desde el detalle del alquiler, o
- un flujo antiguo / script de corrección, o
- una llamada que cerró el alquiler pero olvidó actualizar `disfraces.estado_alquiler`.

Como el trigger no escucha cambios en `alquileres`, el disfraz quedó "huérfano": marcado como alquilado en Inventario pero sin alquiler activo que procesar en Recepción.

### Por qué Recepción no lo muestra (correctamente)

`Recepcion.tsx` y `useAlquileres` filtran por `alquileres.estado IN ('activo','reservado')`. Como el único alquiler está en "devuelto", no hay nada que listar. La UI hace lo correcto; el problema es de datos.

### Plan de corrección

**1. Reforzar el trigger (raíz del problema)**
Crear un nuevo trigger en la tabla `alquileres` que sincronice en sentido inverso:
- Cuando un alquiler pasa a `devuelto / perdido / vencido` → si `disfraces.estado_alquiler = 'alquilado'`, ponerlo en `disponible` (o el estado que corresponda según el flujo).
- Cuando se inserta un alquiler `activo / reservado` → asegurar que `disfraces.estado_alquiler = 'alquilado'`.

Esto cierra el hueco bidireccional que hoy permite el desfase.

**2. Auditoría y corrección masiva**
Detectar todos los disfraces en estado inconsistente con un query:
```sql
-- alquilado sin alquiler activo
SELECT d.sku FROM disfraces d
WHERE d.estado_alquiler = 'alquilado'
  AND NOT EXISTS (SELECT 1 FROM alquileres a 
                  WHERE a.disfraz_id = d.id AND a.estado IN ('activo','reservado'));
```
Y corregirlos en una migración (re-crear alquiler activo o ajustar estado del disfraz).

**3. Decisión puntual para DJ-000417** — necesito que confirmes:
- **A)** El disfraz **sí está físicamente fuera** (cliente lo tiene) → la corrección es **crear un nuevo alquiler activo** vinculado a CLIENTE MOSTRADOR, así aparece en Recepción y se puede procesar la devolución correctamente.
- **B)** El disfraz **ya volvió** y el estado en Inventario quedó mal → la corrección es ponerlo en `disponible` (el trigger reforzado del paso 1 lo hará automático en casos futuros).

### Archivos / cambios a producir (al aprobar)

- 1 migración SQL: nuevo trigger bidireccional en `alquileres` + función asociada.
- 1 migración SQL: corrección puntual de DJ-000417 según opción A o B.
- 1 migración SQL: barrido de otros disfraces inconsistentes (si los hay).
- Sin cambios en UI — la lógica de Recepción es correcta.

