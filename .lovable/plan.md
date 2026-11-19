# Corregir firmas encimadas sobre los Términos y Condiciones

## Qué pasa
Al agregar la línea «SEDE DE RECOJO Y DEVOLUCIÓN», todo el contrato bajó unos milímetros. El sistema solo deja 4 mm libres entre la nota «Al firmar, el cliente declara…» y la línea de firma, pero el dibujo de la firma mide hasta 16 mm de alto y se dibuja hacia arriba desde esa línea. Por eso el trazo cae encima de las cláusulas 4, 5 y 6.

## Qué voy a cambiar
1. **Reservar el alto real de la firma.** La línea de firma siempre quedará al menos 16 mm por debajo de la nota «Al firmar…». Así el dibujo ocupa su propio espacio en blanco.
2. **Hacer espacio en la hoja.** Si no cabe, el contrato compactará un poco más las cláusulas, que es lo que ya hace hoy, y la firma podrá ser un poco más baja (máximo 13 mm). Nada se sale de la hoja ni se corta el «¡Gracias por su preferencia!».
3. **Separación visual.** Quedará un pequeño margen entre la nota de conformidad y los títulos «Aceptado» / «Recibí».
4. **Todas las formas de contrato.** El cambio aplica igual a ACEPTADO, RECIBÍ, «cliente recoge», «otra persona recoge», «entrega después» y contratos con varias prendas, porque todos usan el mismo bloque de firmas.

## Cómo lo verifico
- Una prueba automática que confirme que la firma nunca empieza por encima del final de los términos, incluso con nombres largos, varias prendas y la línea de sede.
- Regenerar en la vista previa un contrato como el de la captura (Sede Breña con firmas) y revisar la imagen del PDF.
- No publico ni reenvío contratos a Kommo sin que lo pidas.

## Detalle técnico
`src/components/alquileres/ContractPDF.ts`: nueva constante `FIRMA_ALTO_IMG` (≈16 mm); en `drawCondicionesYFirmas` la condición de compactación pasa a `fin + FIRMA_ALTO_IMG <= maxFirmasY` y `firmasY = max(fin + FIRMA_ALTO_IMG, …)`; `maxH` de la imagen se limita al espacio disponible (mín. 13 mm). Prueba en `src/test/`.
