

## Indicador "Volumen operativo" desglosado por usuario y módulo

Agregar un nuevo bloque debajo del gráfico **"Tendencia diaria — Altas, Bajas y Movimientos"** que mide, **por usuario y por cada uno de los 6 KPIs operativos** (Altas, Bajas, Movimientos, Alquileres, Devoluciones, Mantenimiento — desglosado en Lavandería + Taller), cuántas veces cada usuario ejecutó la acción.

El bloque tiene **su propio selector de fechas independiente** (Hoy / Semana / Mes / Personalizado), separado del selector global de la página, para poder analizar uso por módulo sin cambiar el resto del dashboard. Excluye al usuario DNI **72696484** en todos los conteos.

### Cómo se ve

Un único `Card` con:
- Encabezado: título + selector propio (mismas 4 pestañas + popover de fechas).
- **Tabla matriz** con columnas: Usuario · Altas · Bajas · Movimientos · Alquileres · Devoluciones · Lavandería · Taller · **Total**.
- Filas ordenadas por Total descendente.
- Última fila "TOTAL" sumando cada columna.
- Estado vacío: "Sin actividad de usuarios en el rango".
- Skeleton durante la carga.

Cada celda muestra el conteo de veces que ese usuario realizó esa acción específica en el rango del bloque. Las columnas se basan en filas de `audit_log` (Altas/Bajas) y en las tablas operativas con `user_id` (Movimientos, Alquileres, Devoluciones, Lavandería, Taller).

### Backend — nueva edge function

Crear `supabase/functions/module-usage-by-user/index.ts` (separada para no recargar la principal y permitir un rango distinto):

- Auth + verificación admin (mismo patrón que `dashboard-metrics`).
- Inputs: `from`, `to` por query string.
- Excluye filas cuyo `user_id` corresponda al perfil con `dni = '72696484'` (resolver UUID al inicio).
- Devuelve:
  ```ts
  {
    range: { from, to },
    rows: Array<{
      user_id: string;
      nombre: string;
      altas: number;
      bajas: number;
      movimientos: number;
      alquileres: number;
      devoluciones: number;
      lavanderia: number;
      taller: number;
      total: number;
    }>;
  }
  ```
- Fuentes:
  - **Altas / Bajas**: `audit_log` con `entidad='disfraces'` y `accion IN ('CREATE','SOFT_DELETE')`, agrupado por `user_id`.
  - **Movimientos**: `movimientos` agrupado por `user_id` y `created_at` en rango.
  - **Alquileres** (creados): `alquileres` por `user_id` y `created_at` en rango.
  - **Devoluciones**: `alquileres` por `user_id` y `fecha_devolucion_real` en rango (estado `devuelto`).
  - **Lavandería**: `ordenes_lavanderia` por `user_id` y `created_at`.
  - **Taller**: `ordenes_taller` por `user_id` y `created_at`.
- Resolver nombres con `profiles.nombre_completo`.

### Frontend

**Nuevo hook** `src/hooks/useModuleUsageByUser.ts` — sigue el patrón de `useDashboardMetrics` (React Query, fetch a la nueva función, key por rango).

**Nuevo componente** `src/components/dashboard/ModuleUsageMatrix.tsx`:
- Recibe `rows`, `isLoading`.
- Renderiza tabla shadcn con columnas listadas arriba, totales por columna, scroll horizontal en pantallas chicas.

**Modificar** `src/pages/Usabilidad.tsx`:
- Insertar el bloque al final de la sección "Volumen operativo" (debajo del gráfico de tendencia diaria).
- Estado local independiente: `moduleRangeKey`, `moduleCustomRange`, `modulePickerOpen` (mismo cálculo `from/to` que el global, pero aislado).
- Selector visual idéntico al global (Tabs + Popover + Calendar), sólo más compacto.

### Archivos a crear / modificar

- **Crear**: `supabase/functions/module-usage-by-user/index.ts`
- **Crear**: `src/hooks/useModuleUsageByUser.ts`
- **Crear**: `src/components/dashboard/ModuleUsageMatrix.tsx`
- **Modificar**: `src/pages/Usabilidad.tsx` (agregar selector y matriz)

Sin migraciones de DB, sin cambios de permisos. La función se despliega automáticamente.

