# Actualización masiva de precios de alquiler

## Qué le ofrecemos al cliente (3 opciones, se pueden combinar)

**Opción A — Por planilla Excel (recomendada para el primer gran cambio)**
1. El sistema descarga un Excel con los disfraces (SKU, nombre, tipo, categoría, talla, precio actual).
2. El cliente llena la columna "PRECIO NUEVO" (lo que deje vacío no cambia).
3. Lo sube; el sistema muestra una vista previa: cuántos cambian, precio antes → después, filas con errores (SKU inexistente, precio inválido).
4. Confirma y se aplica todo de una vez.

**Opción B — Por grupo/filtro dentro del sistema**
- Elegir un grupo (ej. tipo Vestuario + categoría DISNEY + talla niño, o todos los de un mismo nombre/modelo).
- Aplicar: precio fijo (ej. S/ 80), subir/bajar un % (ej. +10%) o sumar/restar un monto (ej. +S/ 5), con redondeo opcional (a S/ 1 o S/ 5).
- Vista previa antes de confirmar.

**Opción C — Por modelo (todas las unidades iguales)**
- Desde el detalle de un disfraz, "aplicar este precio a todas sus unidades hermanas" (mismo nombre, categoría, talla y género).

## Reglas de seguridad
- Solo administradores (o un permiso nuevo "Inventario: cambiar precios").
- Cada cambio queda registrado en el historial (quién, cuándo, precio anterior y nuevo) y se puede revertir el lote completo.
- Contratos ya creados NO cambian: conservan el precio pactado. Solo afecta alquileres nuevos.
- Se pueden incluir o excluir disfraces dados de baja (por defecto excluidos).

## Lo que necesitamos del cliente
1. ¿Qué opción(es) quiere: Excel, por grupo, por modelo?
2. Criterio de precios: ¿precio por modelo, por talla (adulto vs niño), por categoría, o un % general?
3. Si usa Excel: ¿ya tiene una lista de precios? Enviarla con SKU o nombre + talla.
4. Redondeo deseado (entero, múltiplos de 5, con decimales).
5. ¿Quién puede cambiar precios? (solo admin o también otros usuarios).
6. ¿Los disfraces "a pedido" (Otros) también entran?
7. Confirmar que los contratos existentes mantienen su precio.

## Detalles técnicos
- Función en base de datos (RPC) `actualizar_precios_masivo` con verificación de admin/permiso, actualización en una transacción y registro de lote (`precio_lotes` + detalle) para revertir.
- Excel con la librería de hojas ya usable en cliente; emparejamiento por SKU exacto.
- Pruebas: cálculo de %/monto/redondeo, filas inválidas, que contratos no cambien.
