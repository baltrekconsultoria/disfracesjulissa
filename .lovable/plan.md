

## Hacer que TODOS los indicadores respondan al rango seleccionado

Hoy varios bloques de "Usabilidad del App" muestran datos fijos (semana o todos los usuarios) y no cambian al elegir Hoy / Semana / Mes / Personalizado. Vamos a unificar todo para que respeten el rango.

### Qué cambia

**1. Tabla "Último ingreso por usuario"**
- Hoy lista todos los usuarios. Pasa a mostrar **solo usuarios cuyo `last_sign_in_at` cae dentro del rango seleccionado**.
- Si el rango es "Hoy" y un usuario no entró hoy, no aparece.
- Se mantiene el semáforo (verde/ámbar/rojo) pero calculado contra "ahora".
- Si la lista queda vacía, mostrar mensaje "Sin ingresos en el rango seleccionado".

**2. Gráfico "Top 5 usuarios más activos"**
- Hoy es fijo en "semana". Pasa a usar **el rango seleccionado**.
- Renombrar título dinámicamente: "Top 5 usuarios más activos (hoy / semana / mes / rango personalizado)".
- Backend: eliminar el cálculo separado `top_usuarios` basado en `startWeek` y derivarlo del mismo `actividad_por_usuario` (que ya está filtrado por rango), tomando los primeros 5.

**3. Gráfico "Actividad total por día"**
- Ya recibe `serie_actividad` filtrada por rango, pero **no rellena días sin actividad**, por lo que un rango "Hoy" puede verse vacío o con un solo punto desordenado.
- Backend: rellenar la serie con todos los días del rango (igual que ya se hace para `serie_altas/bajas/movimientos` con `dayList`), poniendo 0 cuando no hay actividad.
- Cuando el rango es "Hoy" (un solo día), cambiar la visualización a un único valor grande + barra simple, en lugar de una línea de un punto.

**4. KPIs "Activos hoy / semana / mes"**
- Se mantienen como están (son métricas absolutas de referencia, no dependen del filtro). Solo se ajusta el texto de ayuda para dejar claro que son fijos.

### Cambios técnicos

**`supabase/functions/dashboard-metrics/index.ts`**
- Derivar `top_usuarios` desde `actividad_por_usuario.slice(0, 5)` (mismo rango).
- Construir `serie_actividad` con `dayList` (rellenar ceros).
- Filtrar `ultimo_ingreso` por `last_sign_in_at >= from && <= to` antes de devolverlo.

**`src/pages/Usabilidad.tsx`**
- Pasar `rangeKey` a `ActivityBarChart` para que ajuste el título.
- Cuando `rangeKey === "today"`, renderizar el bloque de "Actividad total por día" como una tarjeta resumen (total del día) en vez del LineChart.
- Mensaje vacío en `LastLoginTable` cuando no haya filas.

**`src/components/dashboard/ActivityBarChart.tsx`**
- Aceptar prop `title` para el subtítulo dinámico.

**`src/components/dashboard/LastLoginTable.tsx`**
- Mostrar fila "Sin ingresos en el rango seleccionado" cuando `data.length === 0`.

### Archivos a modificar

- `supabase/functions/dashboard-metrics/index.ts`
- `src/pages/Usabilidad.tsx`
- `src/components/dashboard/ActivityBarChart.tsx`
- `src/components/dashboard/LastLoginTable.tsx`

Sin migraciones nuevas, sin cambios de permisos. Una sola entrega.

