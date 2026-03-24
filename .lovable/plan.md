

## Plan: Vincular estado "Alquilado" del inventario con el módulo de Recepción

### Problema
Cuando se marca un disfraz como "alquilado" directamente desde el formulario de inventario, no se crea un registro en la tabla `alquileres`, por lo que el disfraz no aparece en el módulo de Recepción para procesar su devolución.

### Solución
Modificar el flujo del formulario de inventario para que al cambiar el estado a "alquilado" se solicite un cliente y se cree automáticamente un registro de alquiler. Además, crear un cliente genérico y alquileres retroactivos para la data existente.

### Cambios

**1. Migración SQL — cliente genérico + alquileres retroactivos**
- Insertar un cliente "CLIENTE MOSTRADOR" (para alquileres registrados sin cliente específico)
- Crear registros en `alquileres` para todos los disfraces con `estado_alquiler = 'alquilado'` que no tengan un alquiler activo, vinculándolos al cliente genérico

**2. `src/components/inventory/DisfrazForm.tsx` — solicitar cliente al marcar "alquilado"**
- Cuando el usuario selecciona estado "alquilado" en el paso de Condición, mostrar un campo adicional para seleccionar un cliente existente (con búsqueda) o usar "CLIENTE MOSTRADOR" por defecto
- Al guardar, si el estado cambió a "alquilado", auto-crear un registro en `alquileres` con el cliente seleccionado y registrar el movimiento de salida
- Si el estado cambia DE "alquilado" a otro valor, no crear alquiler (flujo normal)

**3. `src/hooks/useDisfraces.ts` — agregar lógica de auto-alquiler en `useUpdateDisfraz`**
- Detectar cuando `estado_alquiler` cambia a "alquilado"
- Crear el registro de alquiler y movimiento correspondiente

**4. Hook auxiliar para buscar clientes**
- Reutilizar `useClientes` existente para el selector de cliente en el formulario

### Archivos a modificar
- 1 migración SQL (cliente genérico + data retroactiva)
- `src/components/inventory/DisfrazForm.tsx` (selector de cliente al marcar alquilado)
- `src/hooks/useDisfraces.ts` (lógica auto-alquiler en update)

### Flujo resultante
```text
Inventario: estado → "alquilado"
  ├─ Mostrar selector de cliente
  ├─ Guardar disfraz con estado_alquiler = "alquilado"
  ├─ Crear registro en alquileres (estado: "activo")
  └─ Crear movimiento de salida

Recepción: el disfraz ahora aparece en el historial
  └─ Operador puede procesar la devolución normalmente
```

