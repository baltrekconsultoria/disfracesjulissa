

## Plan: Sincronizar estado "alquilado" entre Inventario y Recepcion

### Problema

Algunos disfraces tienen `estado_alquiler = 'alquilado'` en la tabla `disfraces` pero no tienen un registro correspondiente en la tabla `alquileres` con estado "activo". El modulo de Recepcion consulta la tabla `alquileres`, por lo que esos disfraces no aparecen.

### Solucion en 2 partes

**1. Corregir data existente**

Consultar todos los disfraces con `estado_alquiler = 'alquilado'` que no tengan un alquiler activo en la tabla `alquileres`. Para cada uno, insertar un registro de alquiler con un "CLIENTE MOSTRADOR" generico (crearlo si no existe) y estado "activo".

```text
disfraces (estado_alquiler = 'alquilado')
    ↓ LEFT JOIN alquileres (estado = 'activo')
    ↓ WHERE alquileres.id IS NULL
    → INSERT alquileres (cliente = CLIENTE MOSTRADOR, estado = activo)
```

**2. Prevenir inconsistencias futuras**

Modificar `src/components/inventory/DisfrazDetail.tsx` (o cualquier componente que permita cambiar el estado a "alquilado" fuera del formulario de alta) para que **siempre** requiera seleccionar un cliente y cree automaticamente el registro de alquiler, igual que ya hace `DisfrazForm.tsx`.

Verificar que no exista ninguna ruta en el codigo que permita poner `estado_alquiler = 'alquilado'` sin crear el registro en `alquileres`.

### Cambios

| Accion | Detalle |
|--------|---------|
| Insertar datos | Crear "CLIENTE MOSTRADOR" si no existe, luego insertar alquileres faltantes |
| `src/components/inventory/DisfrazDetail.tsx` | Verificar/proteger cambio de estado a "alquilado" para que siempre cree alquiler |

### Resultado

- Todos los disfraces con estado "alquilado" apareceran en Recepcion inmediatamente
- Cualquier cambio futuro a "alquilado" creara automaticamente el registro de alquiler

