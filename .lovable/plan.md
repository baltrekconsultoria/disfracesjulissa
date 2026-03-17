

## Plan: Crear data de prueba — 5 alquileres activos para Recepción

### Datos existentes
- **5 disfraces**: GALLETA JENGIBRE II (DJ-000031), CUY MAGICO BEBE (DJ-000025), BECERRO II (DJ-000011), ARDILLA ALVIN (DJ-000005), CONEJO TOBY (DJ-000021)
- **3 clientes**: María López, Carlos Mendoza, Ana García Torres
- **0 alquileres activos** actualmente

### Acciones a ejecutar

1. **Insertar 5 alquileres** en tabla `alquileres` con estado `activo`, cada uno asignado a un disfraz diferente y distribuido entre los 3 clientes:

| Disfraz | Cliente | Fecha Salida | Dev. Esperada | Monto |
|---------|---------|-------------|---------------|-------|
| GALLETA JENGIBRE II | María López | 10/03 | 17/03 | S/ 80 |
| CUY MAGICO BEBE | Carlos Mendoza | 12/03 | 19/03 | S/ 60 |
| BECERRO II | Ana García Torres | 08/03 | 15/03 (vencido) | S/ 100 |
| ARDILLA ALVIN | María López | 14/03 | 21/03 | S/ 75 |
| CONEJO TOBY | Carlos Mendoza | 11/03 | 18/03 | S/ 90 |

2. **Actualizar los 5 disfraces** a `estado_general = 'no_disponible'` para reflejar que están fuera de tienda.

3. **Crear piezas** para cada disfraz (2-3 piezas por disfraz) si no tienen, para que la inspección en Recepción funcione correctamente.

### Archivos afectados
Ninguno — solo operaciones de datos en la base de datos.

