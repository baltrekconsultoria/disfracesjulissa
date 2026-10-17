# Cambiar precios de muchos disfraces a la vez

## La propuesta para el cliente

Un botón nuevo en Inventario: **"Cambiar precios"**. Tres pasos, sin complicaciones:

1. **Elige qué disfraces.** Filtra como ya lo hace hoy (tipo, categoría, talla, nombre) o marca los que quiera.
2. **Elige el cambio.** Una sola pregunta con tres respuestas:
   - Poner un precio fijo (ej. S/ 80)
   - Subir o bajar un porcentaje (ej. +10%)
   - Sumar o restar un monto (ej. +S/ 5)
3. **Revisa y confirma.** Ve una lista con "precio actual → precio nuevo" y cuántos disfraces cambian. Un solo botón: **"Aplicar"**.

Después ve un mensaje claro: "Se actualizaron 120 disfraces" con la opción **"Deshacer"**.

## Por qué es una buena opción (principios Apple)
- **Simple:** una sola pantalla, tres pasos, sin términos técnicos.
- **Sin sorpresas:** siempre ve el resultado antes de aplicarlo.
- **Seguro:** puede deshacer el cambio completo si se equivoca.
- **Tranquilidad:** los contratos ya firmados mantienen su precio; solo cambian los alquileres nuevos.
- **Control:** solo las personas autorizadas pueden cambiar precios, y queda registro de quién lo hizo.

## Lo que necesitamos que el cliente nos envíe
1. **Su aprobación** de esta propuesta.
2. **Cómo decide sus precios:** ¿por modelo, por talla (adulto/niño), por categoría o un aumento general?
3. **Redondeo preferido:** ¿precios enteros (S/ 83) o terminados en 0 o 5 (S/ 85)?
4. **Quién puede cambiar precios:** solo administrador o también otros usuarios (nombres).
5. **Si ya tiene una lista de precios** (Excel), que la envíe; podemos cargarla de una vez como primer paso.

## Detalles técnicos (interno)
- Función segura en base de datos que valida permiso, aplica en un solo paso y guarda el lote para poder deshacerlo.
- Registro en historial con precio anterior y nuevo.
- Pruebas de porcentaje, monto, redondeo y que los contratos no cambien.
