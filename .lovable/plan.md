## Problema
Al crear cliente/alquiler aparece: `new row violates row-level security policy for table audit_log`.

Las funciones de auditoría que insertan en `public.audit_log` no son `SECURITY DEFINER`, así que corren como el usuario autenticado. La tabla `audit_log` solo tiene política `SELECT` para admins y **ninguna** política de `INSERT`, por lo que cualquier insert hecho por un usuario no-admin es bloqueado por RLS.

## Solución (1 migración SQL)
Recrear las 7 funciones de trigger de auditoría con `SECURITY DEFINER` (manteniendo cuerpo idéntico y `SET search_path = public`):

- `fn_audit_trigger` (clientes, ubicaciones, disfraces, qrcodes, profiles según uso genérico)
- `fn_audit_alquileres_trigger`
- `fn_audit_piezas_trigger`
- `fn_audit_movimientos_trigger`
- `fn_audit_ordenes_lavanderia_trigger`
- `fn_audit_ordenes_taller_trigger`
- `fn_audit_traslados_trigger`

Esto permite que el insert en `audit_log` se ejecute con privilegios del owner del schema, saltando RLS de forma controlada (el insert solo ocurre desde un trigger, no es invocable desde la API REST).

## Fuera de alcance
- No se cambia la política RLS de `audit_log` (sigue siendo SELECT-only para admins).
- No se tocan otras funciones SECURITY DEFINER existentes ni el flujo del wizard.
