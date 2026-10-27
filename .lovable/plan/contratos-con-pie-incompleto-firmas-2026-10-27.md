# Contratos con pie incompleto (firmas)

## Problema encontrado
En los contratos 000812 y 000813 el pie solo muestra «Aceptado/Recibí» y el nombre. Faltan:
- la línea «DNI N°: …» de cada firma,
- «Firmado: fecha y hora» y «Recibido: fecha y hora» (en la base sí existen: 27/10 16:08 y 16:15/16:17),
- la frase «¡Gracias por su preferencia!».

Causa: el bloque de firmas se dibuja donde terminan las condiciones, con un mínimo de 268 mm, en una hoja A4 de 297 mm. Su contenido llega hasta unos 24 mm más abajo. Cuando la parte de arriba crece (línea de pagos parciales, detalle adicional largo, varias piezas, aviso de traslado, cláusula de datos personales), el bloque baja y su parte inferior se dibuja fuera de la hoja. Por eso unos contratos salen bien y otros no. Los datos guardados están completos; solo falla el dibujo del PDF.

Esto pasa en todas las formas de generar el contrato, porque todas usan la misma función de pie:
- contrato de un disfraz y contrato de varios disfraces,
- cliente que recoge ahora (dos firmas) o después («Pendiente de firma al recoger»),
- recoge el titular o un tercero (aparece una línea extra de «Relación»),
- reimpresión desde el detalle, el PDF de entrega/Recibí y el PDF enviado a Kommo.

## Solución
1. Calcular la altura real del pie (firma, nombre, documento, relación, fecha y hora, agradecimiento) y reservar ese espacio antes del borde inferior, con un margen seguro.
2. Si condiciones + pie no caben, compactar primero el espaciado de las condiciones. Si aun así no cabe, reducir un poco la letra. El contrato se mantiene en una sola página.
3. Pasar el mismo cálculo al contrato de un disfraz y al de varios, para que no vuelvan a diferir.

## Validación
- Pruebas automáticas que generan el PDF en cada caso (recoge ahora o después, titular o tercero, con y sin pagos parciales, detalle largo, varios disfraces, con traslado, con cancelación). Cada prueba confirma que toda la información del pie queda dentro de la hoja y que aparecen el DNI, las fechas y horas y el agradecimiento.
- Volver a generar 000812 y 000813 en la vista previa, sin guardar nada, y revisar las imágenes.
- No se modifican datos, funciones, Kommo ni la publicación.

## Detalle técnico
- `drawFirmas` en `src/components/alquileres/ContractPDF.ts`: ahora usa `Math.max(y + 4, 268)` sin tope. Se reemplaza por `firmasY = min(max(y+4, 268), pageH - alturaPie - 6)`. Si `y + 4 > firmasY`, se aplica el compactado de `drawCondiciones` en dos niveles.
- Se aplica en las dos llamadas (alrededor de las líneas 1097 y 1465).
- Nuevo test en `src/test/` que intercepta `doc.text` y comprueba que la coordenada Y de cada texto es menor que 297 − margen.
