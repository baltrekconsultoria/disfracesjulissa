# Cambiar precios de más de 1000 disfraces a la vez

## La propuesta para el cliente

Un botón nuevo en Inventario: **"Cambiar precios"**, con dos formas de hacerlo. Ambas actualizan miles de disfraces en un solo paso.

### Forma 1 — Con una regla (la más rápida)
1. **Elige el grupo:** todos, o por tipo, categoría, talla (adulto/niño) o nombre.
2. **Elige el cambio:** precio fijo (S/ 80), porcentaje (+10%) o monto (+S/ 5).
3. **Revisa y aplica:** "Se cambiarán 1,240 disfraces" con ejemplos de antes → después. Un botón: **"Aplicar"**.

### Forma 2 — Con Excel (cuando cada modelo tiene su propio precio)
1. **Descarga** la lista de disfraces en Excel (con su precio actual).
2. **Escribe** el precio nuevo en una columna. Lo que quede vacío no cambia.
3. **Sube** el archivo, revisa el resumen ("1,180 cambian, 3 con error") y **aplica**.

Al terminar: "Se actualizaron 1,240 disfraces" con opción **"Deshacer"**.

## Por qué el cliente puede aprobarlo tranquilo
- **Simple:** tres pasos, sin términos técnicos.
- **Masivo de verdad:** miles de disfraces en segundos, no uno por uno.
- **Sin sorpresas:** ve el resultado antes de aplicar.
- **Reversible:** puede deshacer todo el cambio.
- **Contratos protegidos:** los alquileres ya hechos mantienen su precio.
- **Controlado:** solo personas autorizadas, con registro de quién lo hizo.

## Lo que necesitamos que el cliente nos envíe
1. **Aprobación** de la propuesta.
2. **Cómo fija sus precios:** ¿un aumento general, por categoría, por talla o un precio distinto por modelo?
3. **Su lista de precios en Excel**, si la tiene (con código DJ o nombre + talla).
4. **Redondeo:** ¿precios enteros o terminados en 0 o 5?
5. **Quién puede cambiar precios:** solo administrador o también otros (nombres).

## Detalles técnicos (interno)
- Actualización en base de datos en un solo paso (procesa miles de filas sin traer todo a pantalla), con validación de permiso.
- Lote guardado con precio anterior para "Deshacer" y registro en historial.
- Excel emparejado por código DJ exacto; filas inválidas se listan y no se aplican.
- Pruebas: porcentaje, monto, redondeo, filas inválidas y que contratos no cambien.
