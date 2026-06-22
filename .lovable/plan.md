
# Módulo Transferencias entre almacenes

Módulo nuevo y separado del actual **Traslados** (que sigue exclusivo para alquileres). **Transferencias** maneja movimientos operativos masivos o individuales entre los almacenes Breña ⇄ Lince, sin contrato asociado.

## 1. Modelo de datos (migración)

Dos tablas nuevas. Reusamos el patrón y triggers de `traslados`.

**`transferencias`** (cabecera del lote):
- `codigo` (texto autogenerado tipo `TR-000001`)
- `almacen_origen_id`, `almacen_destino_id` → `ubicaciones`
- `estado`: `pendiente | preparado | en_transito | en_destino | recepcionado | cancelado`
- `prioridad`: `alta | media | baja`
- `motivo`, `notas`
- `fecha_limite`
- Responsables por etapa: `solicitado_por`, `preparado_por`, `trasladado_por`, `recibido_en_destino_por`, `recepcionado_por` + sus 5 timestamps (igual a traslados)
- `total_items` (denormalizado para listados rápidos)

**`transferencia_items`** (cada disfraz del lote):
- `transferencia_id`, `disfraz_id` (único por lote)
- `ubicacion_origen_id` (snapshot al crear)
- `ubicacion_destino_final_id` (NULL hasta que el receptor lo asigne escaneando)
- `recepcionado_at`, `recepcionado_por`
- `observacion`

**`transferencia_comentarios`**: mismo patrón que `traslado_comentarios` (rol solicitante/preparador/transportista/receptor_destino/recepcionista_final).

**Triggers (security definer):**
- Audit log para ambas tablas.
- `fn_transferencia_aplicar_estado()` adaptado de `fn_traslado_aplicar_recepcion`:
  - `pendiente → preparado`: mueve todos los items a `EN TRÁNSITO` del origen + movimientos.
  - `→ en_transito`: registra movimientos de salida.
  - `→ en_destino`: mueve todos a `EN TRÁNSITO` del destino.
  - `→ recepcionado`: valida que **todos** los items tengan `ubicacion_destino_final_id`; aplica la ubicación final por item + movimientos. Si falta alguno, `RAISE EXCEPTION`.
- Validar que ambos almacenes existan y `origen != destino`.
- Bloquear agregar disfraces con alquiler `activo/reservado` (esos van por Traslados).

**RLS + GRANTS:** mismas reglas que `traslados` (authenticated CRUD, service_role ALL).

## 2. UI — Página `/transferencias`

Ruta protegida con `requiredModule="transferencias"` (nuevo permiso). Layout estilo Traslados para consistencia visual.

### 2.1 Listado (vista por defecto)
- Header con KPI chips: **Pendientes · En tránsito · Recepcionadas** (mismo patrón que Traslados).
- Filtros: rango de fechas, búsqueda (código, motivo, almacén), origen, destino.
- Cards de lote mostrando: código, ruta `Origen → Destino`, contador de items (`📦 N disfraces`), prioridad, fecha límite con colorimetría, stepper de 4 pasos, responsable de la etapa actual.
- Acción primaria según estado: `Marcar preparado` · `Iniciar tránsito` · `Confirmar llegada` · `Recepcionar`.
- Botón principal arriba: **+ Nueva transferencia**.

### 2.2 Wizard "Nueva transferencia" (4 pasos)

**Paso 1 — Ruta y datos:** origen, destino (Select de almacenes raíz, exclusión mutua), prioridad, fecha límite, motivo.

**Paso 2 — Armar el lote** (3 modos en Tabs, todos alimentan el mismo carrito lateral):
1. **Escaneo QR continuo**: `CameraScanButton` ya existente + HID via `useScannerInput`. Cada escaneo resuelve UUID → disfraz, valida que pertenezca al almacén origen y no esté ya en otro lote pendiente, suma al carrito con feedback sonoro/visual (verde OK, rojo error).
2. **Buscar inventario**: tabla filtrada (categoría, talla, ubicación, búsqueda texto) **prefiltrada por almacén origen**, con checkboxes y "Seleccionar todos los filtrados".
3. **Por ubicación**: árbol `UbicacionTreeSelect` del almacén origen; seleccionar un nodo agrega TODOS sus disfraces hoja (con preview de cantidad y opción de excluir manualmente).

Carrito lateral persistente: lista de items con SKU, nombre, ubicación origen, botón quitar. Contador grande, total visible. Validaciones inline: no permitir items con `estado_alquiler ∈ {alquilado, reservado}` (mostrar badge ⚠ con motivo).

**Paso 3 — Revisión:** resumen agrupado por categoría/talla, banner con totales y advertencias (items con condición "dañado", etc.).

**Paso 4 — Crear:** botón `Crear transferencia` → estado `pendiente`. Toast con código generado y link al detalle.

### 2.3 Detalle del lote (`TransferenciaDetailDialog`)
- Encabezado con código, ruta, estado, prioridad, fecha límite.
- Timeline de 5 hitos (igual al actual de Traslados) con usuario + comentario por etapa.
- Tabla de items: SKU, nombre, ubicación origen, ubicación destino final (o `— pendiente —`), estado de recepción.
- Tabs: **Items** · **Comentarios** · **Auditoría**.
- Acciones contextuales según estado (mismas que la card pero con campo de comentario obligatorio en cada transición).

### 2.4 Diálogo **Recepcionar lote** (clave del flujo)
- Modo principal: **escaneo continuo** con cámara/HID. Cada disfraz escaneado abre un mini-popover para elegir su ubicación final (con preselección sugerida = misma estructura que tenía en origen si existe equivalente en destino, sino `TEMPORAL`).
- Lista en vivo: `X de N recepcionados`, con barra de progreso. Items pendientes en rojo, recepcionados en verde con su ubicación asignada.
- Modo alternativo: tabla manual con `UbicacionQuickSelect` por fila + botón "Aplicar TEMPORAL a todos los pendientes".
- Botón `Finalizar recepción` deshabilitado hasta que **todos** los items tengan ubicación final.

## 3. Integración con módulos existentes

- **Inventario:** badge `🚚 En transferencia` en el listado cuando el disfraz esté en un lote activo; deshabilitar acciones de alquiler/baja mientras esté en tránsito.
- **Trazabilidad:** agregar evento "Transferido en lote TR-XXXXXX" al timeline del disfraz.
- **Movimientos:** ya queda automático vía los triggers (cada paso inserta en `movimientos`).
- **Sidebar:** nuevo ítem "Transferencias" con icono `PackageCheck`, debajo de "Traslados". Badge con count de pendientes.
- **Permisos:** módulo `transferencias` con acciones `ver`, `crear`, `gestionar`, `recepcionar`. Asignar por defecto a roles operativos.

## 4. Archivos a crear/modificar

```text
NUEVOS
  src/pages/Transferencias.tsx
  src/components/transferencias/
    TransferenciaList.tsx
    TransferenciaCard.tsx
    TransferenciaWizard.tsx              (4 pasos)
    builder/
      ScanMode.tsx                       (cámara + HID)
      SearchMode.tsx                     (inventario filtrable)
      LocationMode.tsx                   (árbol de ubicación)
      CarritoSidebar.tsx
    TransferenciaDetailDialog.tsx
    RecepcionarLoteDialog.tsx
  src/hooks/useTransferencias.ts         (queries + mutations + comentarios)

MODIFICADOS
  src/App.tsx                            (nueva ruta protegida)
  src/components/layout/AppSidebar.tsx   (item + badge count)
  src/components/inventory/InventoryList.tsx (badge "en transferencia")
  src/hooks/usePermissions.ts            (módulo nuevo si aplica)

MIGRACIÓN
  transferencias, transferencia_items, transferencia_comentarios + triggers + RLS + GRANTS + permiso
```

## 5. Entregables por iteración

1. Migración + hook `useTransferencias` + página listado vacío.
2. Wizard con modo "Buscar inventario" (caso más simple) end-to-end.
3. Agregar modos "Escaneo QR" y "Por ubicación".
4. Diálogo de recepción con asignación de ubicación final por escaneo.
5. Integraciones (sidebar, badges en inventario, trazabilidad).

¿Apruebo y empiezo por la migración + esqueleto del módulo (paso 1)?
