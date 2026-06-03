## Causa raíz

El error `duplicate key value violates unique constraint "ux_alquiler_activo_disfraz"` lo lanza el índice único parcial que impide tener **más de un alquiler activo/reservado por disfraz**.

Verifiqué en BD que el disfraz `DJ-000601 — PRUEBAS 001` ya tiene el alquiler `#000188` en estado `activo`, pero su columna `disfraces.estado_alquiler` figura como `disponible`. Por eso el `DisfrazPicker` lo mostró como alquilable, el wizard intentó crear un segundo alquiler y el índice lo rechazó con el mensaje técnico.

No es un caso aislado: hay **14 disfraces desincronizados** (alquiler activo pero `estado_alquiler` = disponible / nuevo / devuelto). Casos visibles: DJ-000314, DJ-000126, DJ-000261, DJ-000049, DJ-000506, DJ-000030, DJ-000195, DJ-000659, DJ-000604, DJ-000601, DJ-000036, DJ-000179, DJ-000576, DJ-000553.

El origen más probable es la edición inline de estado en Inventario (ui/inventory-inline-editing), que permite forzar `disponible` aunque exista un alquiler vigente.

## Plan

### 1. Migración SQL (correcciones de datos + reglas)

**a) Reconciliar los 14 desync existentes**
- Si `alquileres.estado = 'activo'` y `contrato_generado_at IS NOT NULL` → `disfraces.estado_alquiler = 'alquilado'`.
- Si `activo` sin contrato sellado o `reservado` → `'reservado'`.

**b) Mejorar `fn_validate_alquiler_disponible` (BEFORE INSERT)**
Antes del chequeo de `estado_alquiler`, añadir:
```sql
IF EXISTS (SELECT 1 FROM alquileres
           WHERE disfraz_id = NEW.disfraz_id
             AND estado IN ('activo','reservado')) THEN
  RAISE EXCEPTION 'El disfraz ya tiene un alquiler vigente (contrato en curso). 
                   Cierra o devuelve el contrato actual antes de generar uno nuevo.';
END IF;
```
Así, en lugar del error críptico de índice único, el usuario verá un mensaje claro en español.

**c) Nuevo trigger `fn_protect_disfraz_estado` (BEFORE UPDATE en `disfraces`)**
Impide bajar `estado_alquiler` a `disponible` / `nuevo` cuando aún existe un alquiler `activo`/`reservado` para ese disfraz. Mensaje:
> "No se puede marcar como disponible: existe el contrato N° XXXXXX vigente."

### 2. Frontend — sin cambios de lógica de negocio

- `useCreateAlquiler` ya muestra el mensaje de error del backend vía toast → con la mejora del trigger el usuario verá el mensaje claro automáticamente.
- Opcional: en `AlquilerWizard` (paso 4, antes del submit) consultar `alquileres` por `disfraz_id` con `estado in ('activo','reservado')` y mostrar advertencia inline antes de intentar la inserción. **Recomiendo no añadirlo** porque el trigger ya cubre el caso y evitamos una consulta extra; basta con el toast.

### 3. Verificación post-migración

- Repetir la consulta de desincronización → debe devolver 0 filas.
- Intentar crear un alquiler para DJ-000601 → debe rechazarse con el mensaje en español.
- Intentar editar inline en Inventario el estado de un disfraz con alquiler vigente a "disponible" → debe rechazarse.

## Detalles técnicos (resumen para revisión)

- Archivos: solo una migración SQL nueva. Sin cambios en código React.
- Sin cambios en RLS ni en GRANTs (las tablas ya existen).
- El índice único `ux_alquiler_activo_disfraz` se mantiene como red de seguridad de último recurso.

¿Procedo con la migración?