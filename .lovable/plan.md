

## Plan: Lógica funcional completa para Lavandería y Taller

### Resumen
Implementar el flujo interactivo completo en ambos módulos con modales de detalle, transiciones de estado paso a paso, y las dos opciones de destino en Taller (lavandería o inventario). La regla de negocio es: todo disfraz debe pasar por lavandería al menos una vez antes de volver al inventario.

### 1. Hook `useLavanderia.ts` — nueva mutación `useIniciarLavado`
- Mutación que cambia estado de `pendiente` → `en_proceso` en `ordenes_lavanderia`.
- No requiere cambios en DB, el enum ya soporta `en_proceso`.

### 2. Hook `useTaller.ts` — dos cambios
- **Nueva mutación `useIniciarTaller`**: cambia estado de `pendiente` → `en_reparacion`.
- **Modificar `useCompletarTaller`**: agregar parámetro `destino: "lavanderia" | "inventario"`.
  - Si `destino === "lavanderia"`: crear orden de lavandería automática, generar movimiento `envio_lavanderia`, mantener disfraz como `no_disponible`.
  - Si `destino === "inventario"`: comportamiento actual (disfraz → disponible).

### 3. Página `Lavanderia.tsx` — modal de detalle con flujo paso a paso
- Al hacer click en una fila (no completada), abrir un **modal de detalle** que muestre:
  - Info del disfraz (SKU, nombre, estado actual)
  - Comentarios de daños registrados (desde recepción u origen)
  - Estado actual de la orden
- **Si estado = `pendiente`**: mostrar botón "Iniciar Lavado" que cambia a `en_proceso`.
- **Si estado = `en_proceso`**: mostrar la inspección de piezas actual (checklist OK/Dañado) + botones "Finalizar → Inventario" y "Enviar a Taller".
- Filtro por defecto: `pendiente` para ver la cola de trabajo.
- Órdenes completadas desaparecen de la vista por defecto.

### 4. Página `Taller.tsx` — modal de detalle con flujo paso a paso
- Al hacer click en una fila, abrir **modal de detalle** con:
  - Info del disfraz y pieza afectada
  - Comentarios de daño
  - Estado actual de la orden
- **Si estado = `pendiente`**: botón "Iniciar Reparación" (→ `en_reparacion`).
- **Si estado = `en_reparacion`**: mostrar dos opciones:
  - "Enviar a Lavandería" — crea orden lavandería automática, completa la orden de taller
  - "Finalizar Reparación" — envía directo a inventario como disponible
- Campo de comentarios editable antes de completar.

### Archivos afectados
- `src/hooks/useLavanderia.ts` — agregar `useIniciarLavado`
- `src/hooks/useTaller.ts` — agregar `useIniciarTaller`, modificar `useCompletarTaller` con destino
- `src/pages/Lavanderia.tsx` — reemplazar flujo con modal de detalle paso a paso
- `src/pages/Taller.tsx` — reemplazar botón "Completar" con modal de detalle paso a paso

