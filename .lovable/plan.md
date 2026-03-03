

## Plan: Redisenar Lavanderia con flujo post-recepcion

El modulo de Lavanderia se transforma para reflejar el flujo real del negocio segun el diagrama: lo que se recepciona va primero a lavanderia, luego se inspecciona y segun el estado se envia a Inventario (disponible) o a Taller (si esta danado).

### Flujo

```text
Recepcion (devolucion)
    │
    ▼
LAVANDERIA (lavado, ~2 dias)
    │
    ▼
Inspeccion de piezas + comentarios
    │
    ├─ OK ──────► INVENTARIO (disponible)
    │
    └─ Danado ──► TALLER (orden automatica)
```

### Cambios

**1. Fuente de datos: mostrar disfraces recepcionados**

Actualmente Lavanderia tiene un boton "Enviar a Lavanderia" manual. El nuevo flujo es:
- Al registrar una devolucion en Recepcion, el disfraz **automaticamente** debe llegar a Lavanderia como orden pendiente.
- Modificar `useDevolucionAlquiler` en `useAlquileres.ts` para que al devolver un alquiler, ademas de marcar el alquiler como "devuelto", cree automaticamente una orden de lavanderia (`ordenes_lavanderia`) con estado "pendiente".
- Eliminar el disfraz de "disponible" inmediatamente — dejarlo en "no_disponible" hasta que pase por lavanderia.

**2. Redisenar la pagina `Lavanderia.tsx` con flujo de inspeccion:**

Reemplazar el boton "Completar" simple por un **dialogo de inspeccion** que incluya:
- Lista de piezas del disfraz (fetch de `piezas` por `disfraz_id`) con estado actual
- Posibilidad de cambiar el estado de cada pieza (ok, danado, perdido)
- Campo de comentarios generales sobre el estado post-lavado
- **Dos acciones de cierre:**
  - **"Enviar a Inventario"** — si todas las piezas estan OK: marca orden completada, disfraz a "disponible", genera movimiento `retorno_lavanderia`
  - **"Enviar a Taller"** — si hay piezas danadas: marca orden completada, crea automaticamente una `orden_taller` con origen "lavanderia", genera movimiento `envio_taller`

- Mantener el boton "Enviar a Lavanderia" manual como opcion secundaria (para casos fuera de recepcion como inspeccion directa).

**3. Actualizar hook `useLavanderia.ts`:**

- Modificar `useCompletarLavanderia` para aceptar parametros adicionales:
  - `destino: "inventario" | "taller"` 
  - `piezasActualizadas: { id: string; estado_pieza: PiezaEstado }[]` (estados de piezas inspeccionadas)
  - `comentarios: string`
  - `tipoTrabajo?: OrdenTallerTipoTrabajo` (si va a taller)
- Si destino es "taller": crear orden en `ordenes_taller` con origen "lavanderia" y datos del disfraz
- Si destino es "inventario": actualizar disfraz a "disponible"

**4. Actualizar `useAlquileres.ts` (useDevolucionAlquiler):**

- Al registrar devolucion, ademas de lo actual:
  - Crear orden en `ordenes_lavanderia` con `disfraz_id`, estado "pendiente"
  - NO poner el disfraz como "disponible" (dejarlo "no_disponible" hasta que pase lavanderia)

### Archivos afectados
- `src/hooks/useAlquileres.ts` — devolucion crea orden de lavanderia automaticamente, no marca disponible
- `src/hooks/useLavanderia.ts` — completar con inspeccion, destino inventario/taller
- `src/pages/Lavanderia.tsx` — dialogo de inspeccion con lista de piezas y doble destino
- (sin cambios en DB: usa tablas existentes `ordenes_lavanderia`, `ordenes_taller`, `piezas`)

