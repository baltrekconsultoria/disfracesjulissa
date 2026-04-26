## Cambiar "Último ingreso" a "Última actividad" (uso real del sistema)

Reemplazar la métrica basada en `auth.users.last_sign_in_at` (que sólo se actualiza al hacer login con DNI+password) por una métrica basada en **la última acción operativa real** de cada usuario. Así, si JUANA registró 10 movimientos hoy, aparecerá como "activa hoy" aunque no haya vuelto a loguearse.

### Cómo se calcula la "Última actividad"

Para cada usuario (excluyendo DNI `72696484`), tomamos el **MAX(timestamp)** entre estas fuentes:

- `audit_log.created_at` donde `user_id = X` (cubre Altas/Bajas/Updates de disfraces, alquileres, lavandería, taller, etc. — los triggers ya registran todo)
- `movimientos.created_at`
- `alquileres.created_at` y `alquileres.fecha_devolucion_real`
- `ordenes_lavanderia.created_at`
- `ordenes_taller.created_at`

Como fallback, si un usuario no tiene ninguna acción registrada nunca, se usa `auth.users.last_sign_in_at` (para no perder usuarios que sí entran pero no operan).

### Cambios concretos

**`supabase/functions/dashboard-metrics/index.ts`**
- Reemplazar el bloque actual de `ultimo_ingreso` (líneas 127–156).
- Para cada `profile` activo (≠ excluido):
  1. Consultar `MAX(created_at)` por `user_id` en cada tabla operativa dentro del rango de la query (`fromIso`–`toIso`).
  2. Tomar el máximo entre todos los timestamps obtenidos.
  3. Si no hay ninguno en el rango, intentar con `auth.users.last_sign_in_at` (sólo si cae en el rango).
- Calcular `dias_desde_ultimo = floor((now - maxTs)/86400000)`.
- Devolver el mismo shape que ya espera el frontend:
  ```ts
  { user_id, nombre, last_sign_in_at, dias_desde_ultimo }
  ```
  (mantenemos el nombre del campo `last_sign_in_at` para no tocar el hook ni la tabla; ahora representa "última actividad").
- Filtrar fuera al usuario excluido y a los que no tengan actividad alguna en el rango.
- Ordenar descendente por timestamp.

**`src/components/dashboard/LastLoginTable.tsx`**
- Cambiar título de columna **"Último ingreso"** → **"Última actividad"**.
- Cambiar tooltip/texto vacío: "Sin actividad en el rango seleccionado" (ya está así).
- Cambiar texto "Nunca ingresó" → "Sin actividad".

**`src/pages/Usabilidad.tsx`**
- Cambiar título del Card **"Último ingreso por usuario"** → **"Última actividad por usuario"**.
- Actualizar subtítulo/descripción si existe para reflejar que mide uso real (acciones), no logins.

### Qué NO cambia

- El shape de datos del endpoint (`last_sign_in_at`, `dias_desde_ultimo`) → frontend sigue funcionando sin tocar el hook.
- El semáforo (verde <3d, amarillo 3–7d, rojo >7d / sin actividad) sigue igual.
- Las otras métricas (Activos hoy/semana/mes, Top 5, Volumen, Matriz por módulo) no se tocan.
- No hay migraciones de DB ni cambios de permisos.

### Resultado esperado

Con tu ejemplo: JUANA aparecerá hoy con "0d" (verde) porque su última acción operativa (uno de los 10 movimientos) fue hoy, aunque su último login con password haya sido hace 5 días. La data se actualiza automáticamente al recargar el dashboard, sin necesidad de re-procesar nada en la base.

### Archivos a modificar

- `supabase/functions/dashboard-metrics/index.ts`
- `src/components/dashboard/LastLoginTable.tsx`
- `src/pages/Usabilidad.tsx`

Sin migraciones. Sin nuevos permisos. Una sola entrega.