

## Dashboard de Usabilidad — Indicadores generales (versión simplificada)

Solo lo esencial para responder dos preguntas: **¿quién usa el app?** y **¿cuánto se está cargando?**

---

### Indicadores (10 en total, agrupados en 3 secciones)

**Sección 1 — Actividad de usuarios** (¿quién usa el app?)

1. **Usuarios activos hoy / esta semana / este mes** — 3 KPIs grandes
2. **Último ingreso por usuario** — tabla con semáforo (verde <3d, ámbar 3-7d, rojo >7d)
3. **Actividades por usuario** — gráfico de barras (selector día/semana/mes)
4. **Top 5 usuarios más activos** — ranking de la semana

**Sección 2 — Volumen operativo** (¿cuánto se hace?)

5. **Disfraces dados de alta** — día / semana / mes
6. **Disfraces dados de baja** — día / semana / mes
7. **Movimientos registrados** — día / semana / mes
8. **Alquileres y devoluciones procesadas** — día / semana / mes

**Sección 3 — Distribución del trabajo** (¿en qué módulos?)

9. **Actividades por módulo** — barras (Inventario, Recepción, Lavandería, Taller, Movimientos, Usuarios)
10. **Órdenes de mantenimiento creadas** — lavandería + taller, día / semana / mes

---

### Filtros globales

- **Rango de fechas** — Hoy / Semana / Mes / Personalizado
- Sin filtros adicionales (mantener simple)

---

### Fuente de datos

Todo sale de tablas existentes — **no hace falta crear nada nuevo**:
- `audit_log` → indicadores 1, 2, 3, 4, 5, 6, 9
- `auth.users.last_sign_in_at` → indicador 2 (vía edge function admin)
- `movimientos` → indicador 7
- `alquileres` → indicador 8
- `ordenes_lavanderia` + `ordenes_taller` → indicador 10

---

### Arquitectura

```text
/dashboard (ruta nueva, solo admin)
  ├── Filtro de rango de fechas (arriba)
  ├── Sección 1 — KPIs DAU/WAU/MAU + tabla último ingreso + gráfico actividad
  ├── Sección 2 — 4 KPIs operativos con mini-tendencia
  └── Sección 3 — Barras por módulo + órdenes de mantenimiento
```

- **Edge function `dashboard-metrics`** (admin-only, valida JWT + rol):
  - Lee `auth.users.last_sign_in_at` con service role
  - Agrega conteos de `audit_log`, `movimientos`, `alquileres`, `ordenes_*`
  - Devuelve JSON consolidado parametrizable por rango de fechas
- **Frontend:** `src/pages/Dashboard.tsx` con `recharts` (ya disponible) y paleta de marca
- **Permisos:** módulo `dashboard` con acción `view`, asignado solo a admin

---

### Archivos a crear/modificar

- `supabase/migrations/...` — registrar permiso `dashboard.view` y asignarlo al rol admin
- `supabase/functions/dashboard-metrics/index.ts` — edge function nueva
- `src/pages/Dashboard.tsx` — página nueva
- `src/hooks/useDashboardMetrics.ts` — hook con React Query
- `src/components/dashboard/` — `KpiCard.tsx`, `LastLoginTable.tsx`, `ActivityChart.tsx`, `ModuleBarChart.tsx`
- `src/App.tsx` — registrar ruta `/dashboard`
- `src/components/layout/AppSidebar.tsx` — ítem "Dashboard" condicional por permiso

Una sola entrega, ~30 minutos de trabajo.

