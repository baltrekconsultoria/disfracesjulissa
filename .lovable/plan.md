
## Plan: 2 hallazgos de seguridad (nivel warn)

### 1. PII de clientes (DNI, email, teléfono) expuesta a todo staff con permiso

**Situación actual**: la policy `clientes_select_staff` deja leer **todas las columnas** a cualquier usuario con `inventario:read/write` o `recepcion:read/write`. Eso incluye `dni`, `email`, `telefono`, `direccion`, `notas`.

**Propuesta** — minimización por columnas usando una vista pública + revocar SELECT directo a no-admins:

a. Crear vista `public.clientes_publico` (security invoker) que expone solo: `id, nombre, activo, created_at, updated_at` (sin PII).

b. Crear función `public.can_view_cliente_pii()` que devuelva true si el usuario es admin **o** tiene permiso `alquileres:write` (los que generan contratos y necesitan datos de contacto). Inventario y Recepción se quedan solo con datos no-sensibles vía la vista.

c. Reemplazar la policy `clientes_select_staff` por una más estricta: SELECT sobre `clientes` solo para admin + `alquileres:write`. El resto del staff usa la vista.

d. Adaptar el frontend:
- `ClientePicker` y flujos de **Alquileres** siguen usando `clientes` (necesitan teléfono/DNI para el contrato) — no cambia nada visible.
- Cualquier listado que solo muestre nombre (si lo hubiera en Inventario/Recepción) pasa a `clientes_publico`. Revisaré `useClientes` y sus consumidores para confirmar; si todos los usos actuales requieren PII, basta con ajustar el módulo de permisos: quien hoy ve clientes ya está en flujos de alquiler.

**Decisión a confirmar**: ¿Restringimos PII a **admin + alquileres:write** únicamente, o también incluyes a `recepcion:write` (porque en devoluciones a veces se llama al cliente)?

### 2. Realtime sin políticas en `realtime.messages`

**Situación**: cualquier usuario autenticado puede suscribirse a cualquier canal Postgres Changes / Broadcast.

**Propuesta**: agregar RLS sobre `realtime.messages` que limite las suscripciones a usuarios con permiso en el módulo correspondiente:

```sql
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "realtime_authenticated_scoped"
ON realtime.messages FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'admin')
  OR (topic LIKE 'movimientos%'        AND has_permission(auth.uid(), 'inventario', 'read'))
  OR (topic LIKE 'alquileres%'         AND has_permission(auth.uid(), 'alquileres', 'read'))
  OR (topic LIKE 'ordenes_lavanderia%' AND has_permission(auth.uid(), 'lavanderia', 'read'))
  OR (topic LIKE 'ordenes_taller%'     AND has_permission(auth.uid(), 'taller', 'read'))
  OR (topic LIKE 'traslados%'          AND has_permission(auth.uid(), 'traslados', 'read'))
  OR (topic LIKE 'recepcion%'          AND has_permission(auth.uid(), 'recepcion', 'read'))
);
```

Si el proyecto **no usa Realtime actualmente** (no veo `.channel(...)` activos en la revisión rápida), aplicamos la policy igual como defensa preventiva sin impacto funcional.

### Entregables

- **Migración 1**: vista `clientes_publico` + nueva policy SELECT estricta en `clientes`.
- **Migración 2**: RLS en `realtime.messages` con scoping por topic.
- Marcar ambos hallazgos como resueltos y actualizar `security-memory`.

### Preguntas antes de implementar

1. **PII clientes**: ¿qué roles operacionalmente necesitan ver DNI/email/teléfono? Mi recomendación: **admin + alquileres:write** (los que firman contratos). ¿Lo dejo así o agrego también recepción?
2. ¿Confirmas que el frontend actual de Inventario/Recepción **no** muestra datos de contacto del cliente fuera del módulo de Alquileres? (Reviso al implementar.)
