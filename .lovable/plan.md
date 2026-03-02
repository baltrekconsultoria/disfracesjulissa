

## Plan: Construcción de los 5 módulos pendientes

Basado en el flujo AS-IS del documento, el ciclo de vida de un disfraz es:

```text
Almacén → Selección → Alquiler/Salida → Devolución → Lavandería (1-4 días) → Taller (5-7 días si aplica) → Retorno a Almacén
```

### Orden de construcción (por dependencias)

```text
1. Movimientos ──────► Columna vertebral de trazabilidad
2. Alquileres ───────► Genera movimientos de salida/devolución
3. Lavandería ───────► Post-devolución, genera movimientos
4. Taller ───────────► Post-lavandería o directo, genera movimientos
5. Trazabilidad QR ──► Vista consolidada de todo lo anterior
```

---

### Módulo 1: Movimientos

**Tabla `movimientos`:**
- `id`, `disfraz_id` (FK), `tipo` (enum: entrada, salida, transferencia, envio_lavanderia, retorno_lavanderia, envio_taller, retorno_taller), `ubicacion_origen_id`, `ubicacion_destino_id`, `motivo` (text), `user_id`, `created_at`
- RLS: lectura autenticados, inserción autenticados
- Trigger de auditoría

**UI:** Página con listado filtrable por tipo/disfraz/fecha, registro manual de movimiento. Los demás módulos generan movimientos automáticamente.

---

### Módulo 2: Alquileres

**Tabla `clientes`:**
- `id`, `nombre`, `dni`, `telefono`, `email`, `direccion`, `notas`, `activo`, `created_at`
- Basado en el flujo AS-IS: actualmente no hay base de datos de clientes, todo está en redes sociales

**Tabla `alquileres`:**
- `id`, `disfraz_id` (FK), `cliente_id` (FK), `fecha_salida`, `fecha_devolucion_esperada`, `fecha_devolucion_real`, `estado` (enum: reservado, activo, devuelto, vencido), `monto`, `garantia`, `notas`, `user_id`, `created_at`
- Al crear alquiler: genera movimiento tipo "salida" + actualiza `estado_general` del disfraz a `no_disponible`
- Al devolver: genera movimiento tipo "entrada", puede derivar a lavandería automáticamente

**UI:** Registro de alquiler con selección de cliente y disfraz, listado con estados, botón de devolución.

---

### Módulo 3: Lavandería (mejorado con el flujo AS-IS)

Del documento: el proceso toma 1-4 días. Los disfraces van a lavandería después de cada devolución.

**Tabla `ordenes_lavanderia`:**
- `id`, `disfraz_id` (FK), `fecha_ingreso` (timestamp, obligatorio), `fecha_salida_estimada`, `fecha_salida_real`, `estado` (enum: pendiente, en_proceso, completado), `comentarios` (text, para registrar imperfecciones detectadas durante el lavado), `prioridad` (enum: normal, urgente), `tipo_lavado` (text, ej: lavado seco, planchado, desinfección), `user_id`, `created_at`
- Al crear orden: genera movimiento tipo "envio_lavanderia", estado del disfraz pasa a `no_disponible`
- Al completar: genera movimiento tipo "retorno_lavanderia". Si tiene imperfecciones en comentarios, puede derivar a Taller
- Trigger de auditoría

**Mejoras sobre el flujo actual:**
- Fecha de ingreso obligatoria para trazabilidad (solicitado por el usuario)
- Campo de comentarios para registrar imperfecciones encontradas durante el lavado
- Estimación de fecha de salida para planificación
- Posibilidad de derivar directamente a Taller si se detecta daño

**UI:** Enviar a lavandería (con fecha de ingreso auto-rellenada), campo de comentarios/imperfecciones, listado con estados y días transcurridos, botón de completar con opción "Derivar a Taller".

---

### Módulo 4: Taller (mejorado con el flujo AS-IS)

Del documento: las reparaciones toman de 5-7 días. El taller se encarga de reparar daños detectados en lavandería o durante el alquiler.

**Tabla `ordenes_taller`:**
- `id`, `disfraz_id` (FK), `pieza_id` (FK, opcional - si la reparación es de una pieza específica), `fecha_ingreso` (timestamp, obligatorio), `fecha_salida_estimada`, `fecha_salida_real`, `estado` (enum: pendiente, en_reparacion, completado), `tipo_trabajo` (enum: costura, parche, reemplazo, limpieza_profunda, otro), `comentarios` (text, para describir la imperfección y el trabajo realizado), `costo` (numeric, opcional), `origen` (enum: lavanderia, devolucion, inspeccion - de dónde viene la orden), `user_id`, `created_at`
- Al crear orden: genera movimiento tipo "envio_taller", actualiza pieza a `en_reparacion` si aplica
- Al completar: genera movimiento tipo "retorno_taller", actualiza pieza a `ok`, recalcula `estado_general` del disfraz
- Trigger de auditoría

**Mejoras sobre el flujo actual:**
- Fecha de ingreso obligatoria (solicitado por el usuario)
- Campo de comentarios detallado para describir la imperfección y el trabajo realizado
- Vinculación opcional con pieza específica para saber exactamente qué se reparó
- Origen de la orden para trazabilidad (viene de lavandería, devolución directa o inspección)
- Costo opcional para control de gastos de mantenimiento

**UI:** Enviar a taller (con fecha de ingreso, tipo de trabajo, comentarios sobre imperfección), listado con estados y días transcurridos, botón de completar que actualiza estado de pieza automáticamente.

---

### Módulo 5: Trazabilidad QR

**Sin tablas nuevas.** Consulta consolidada de: movimientos + alquileres + lavandería + taller + audit_log.

**UI:** Ingresar SKU o escanear QR → timeline visual con todo el historial del disfraz (quién lo alquiló, cuándo fue a lavandería, qué reparaciones tuvo, dónde está ahora).

---

### Resumen de cambios en base de datos

| Elemento | Tipo |
|---|---|
| `movimiento_tipo` | Nuevo enum |
| `orden_lavanderia_estado` | Nuevo enum |
| `orden_taller_estado` | Nuevo enum |
| `orden_taller_tipo_trabajo` | Nuevo enum |
| `orden_taller_origen` | Nuevo enum |
| `alquiler_estado` | Nuevo enum |
| `movimientos` | Nueva tabla + RLS + trigger auditoría |
| `clientes` | Nueva tabla + RLS + trigger auditoría |
| `alquileres` | Nueva tabla + RLS + trigger auditoría |
| `ordenes_lavanderia` | Nueva tabla + RLS + trigger auditoría |
| `ordenes_taller` | Nueva tabla + RLS + trigger auditoría |

### Archivos nuevos por módulo

Cada módulo incluye: página, hook, componentes de listado/formulario, y ruta en el sidebar + App.tsx.

### Flujo integrado post-mejora

```text
Devolución de alquiler
  └─► Lavandería (fecha_ingreso, comentarios de imperfecciones)
        ├─► OK → Retorno a almacén (disponible)
        └─► Imperfección detectada → Taller (fecha_ingreso, comentarios, tipo_trabajo)
              └─► Completado → Retorno a almacén (disponible)
```

Cada paso genera un movimiento automático y queda registrado en la trazabilidad QR.

