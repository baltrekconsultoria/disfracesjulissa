

## Plan: Limpiar datos de prueba y reiniciar secuencia SKU

### Estado actual
- **6 disfraces** de prueba
- **17 piezas** asociadas
- **2,546 registros** en audit_log
- **Secuencia SKU** en 63 (próximo sería DJ-000064)

### Acciones (1 sola aprobación)

Ejecutar con la herramienta de datos:

1. `DELETE FROM piezas` — eliminar todas las piezas
2. `DELETE FROM audit_log` — limpiar historial de auditoría de prueba
3. `DELETE FROM disfraces` — eliminar todos los disfraces
4. `ALTER SEQUENCE disfraces_sku_seq RESTART WITH 1` — reiniciar secuencia para que el próximo SKU sea DJ-000001

No se tocan ubicaciones, perfiles ni roles.

