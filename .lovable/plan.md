

## Limpieza de datos de prueba + ajuste de indicadores diarios

### Parte 1 — Limpieza de datos en la base

Eliminar registros generados por el usuario con DNI **72696484** y disfraces de prueba para que los indicadores reflejen actividad real.

**Paso previo (verificación):** Identificar el `user_id` (UUID) del perfil cuyo `dni = '72696484'` y listar cuántos registros existen en cada tabla antes de borrar, para mostrarte el conteo y confirmar.

**Alcance de la limpieza:**

1. **Disfraces "PRUEBA":** todos los `disfraces` cuyo `nombre` contenga `PRUEBA` o `PRUEBAS` (case-insensitive). Como `disfraces` no permite DELETE físico, se hará **soft delete** (`activo=false`, `deactivated_at=now()`, `deactivated_reason='LIMPIEZA DATOS PRUEBA'`).
2. **Datos del usuario 72696484:**
   - `audit_log` → DELETE físico de filas con `user_id = <uuid>` (es la tabla que alimenta los indicadores).
   - `movimientos` → DELETE físico de filas con `user_id = <uuid>`.
   - `alquileres`, `ordenes_lavanderia`, `ordenes_taller` creadas por ese usuario → DELETE físico.
   - `disfraces` con `created_by = <uuid>` → soft delete.
   - `piezas` asociadas a esos disfraces → DELETE físico (la tabla sí permite DELETE).
3. **NO se elimina:** el perfil del usuario, su rol, ni sus permisos. Solo su rastro de actividad y datos creados.

**Cómo se ejecuta:**
- Las tablas con DELETE bloqueado (`audit_log`, `movimientos`, `alquileres`, `ordenes_*`) requieren una **migración** que ejecute los DELETE con privilegios elevados (las políticas RLS actuales no permiten DELETE desde el cliente).
- Las tablas con UPDATE permitido (`disfraces`) se actualizan vía la herramienta de inserción de datos.

### Parte 2 — Indicadores diarios en "Usabilidad del App"

Actualmente los KPIs **Altas**, **Bajas** y **Movimientos** muestran el total acumulado del rango seleccionado. Se cambia a vista **diaria** clara:

**Cambios en la edge function `dashboard-metrics`:**
- Agregar al payload tres nuevas series temporales por día dentro del rango:
  - `serie_altas: [{ fecha, total }]`
  - `serie_bajas: [{ fecha, total }]`
  - `serie_movimientos: [{ fecha, total }]`
- Mantener los totales agregados existentes (para los KPIs grandes).

**Cambios en la página `Usabilidad.tsx`:**
- Cada KPI card de Altas / Bajas / Movimientos muestra:
  - Valor grande = **total del día de hoy** (no del rango completo)
  - Subtítulo = "Total del rango: N"
  - Mini-gráfico de tendencia (sparkline / mini línea) con la serie diaria
- Agregar debajo de los KPIs un gráfico de líneas combinado con las 3 series (Altas / Bajas / Movimientos por día) usando los colores de marca: Terracotta, Salvia, Crema-oscuro.

### Archivos a modificar

- `supabase/migrations/...` (nueva) — DELETE de `audit_log`, `movimientos`, `alquileres`, `ordenes_lavanderia`, `ordenes_taller` + soft delete de `disfraces` para el usuario 72696484 y disfraces "PRUEBA".
- `supabase/functions/dashboard-metrics/index.ts` — agregar `serie_altas`, `serie_bajas`, `serie_movimientos` y conteo "hoy" para cada uno.
- `src/hooks/useDashboardMetrics.ts` — extender la interfaz TypeScript con los nuevos campos.
- `src/pages/Usabilidad.tsx` — mostrar valor diario + sparkline en KPIs y nuevo gráfico de tendencia diaria triple.
- `src/components/dashboard/KpiCard.tsx` — soportar prop opcional `sparklineData` y `subtitle`.

### Confirmación requerida

Antes de ejecutar, te confirmo el **conteo exacto** de registros que se borrarán por tabla. Si quieres puedo:
- (A) Ejecutar la verificación primero y mostrarte los números, luego pedir tu OK para borrar.
- (B) Aplicar todo de una vez (verificación + limpieza + cambios de UI) en una sola pasada.

Indícame A o B al aprobar el plan.

