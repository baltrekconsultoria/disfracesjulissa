# Firmas del contrato: corrección definitiva y contrato 000893

## Por qué siguió fallando
El primer arreglo reservaba espacio para la firma, pero en un contrato como el 000893 los términos empiezan muy abajo de la hoja, por el cuadro de pagos, la línea de sede y el cuadro RECOGE/DEVUELVE. Con la letra más pequeña que permitía el sistema, los términos seguían sin caber. Entonces la línea de firma se quedaba fija al pie y cruzaba la nota «Al firmar…». Lo medí: con los términos empezando a la altura del 000893, la nota termina justo donde está la línea de firma.

## Qué voy a cambiar
1. **Regla fija:** la línea de firma nunca podrá quedar sobre la nota «Al firmar…». Siempre habrá un espacio libre para el trazo entre la nota y la línea.
2. **Ajuste automático de los términos:** si no caben, la letra de los términos se reduce poco a poco hasta que entren. Nada se corta.
3. **Respaldo si aun así falta espacio:** se recortan un poco los espacios vacíos de la parte de arriba (entre recuadros). Tu captura muestra que ahí sobra espacio, así que el pie entra sin achicar demasiado la letra.
4. **Se aplica a todo:** ACEPTADO, RECIBÍ, cliente recoge, otra persona recoge, entrega después y varias prendas, porque todos usan el mismo bloque.

## Contrato 000893
- Regenerar sus PDF ACEPTADO y RECIBÍ con la corrección y reemplazar las copias guardadas, igual que hicimos con el 000839.
- Adjuntar el PDF corregido al mismo Lead de Kommo, sin reenviar WhatsApp ni cambiar la etapa.
- Revisar la imagen del PDF regenerado antes de darlo por bueno.

## Cómo lo verifico, sin reprocesos
- Prueba automática con el caso real del 000893 y casos peores (más abajo, nombres largos, tercero que recoge): la línea de firma siempre queda debajo de la nota y el pie dentro de la hoja.
- Generar el PDF y mirar la imagen de la hoja completa antes de avisarte.
- No publico sin que lo pidas.

## Detalle técnico
`ContractPDF.ts`: niveles de compactación extendidos hasta fs≈4.5; `calcularPosicionFirmas` garantiza `firmasY >= finNota + FIRMA_ALTO_IMG_MIN`; si al nivel mínimo no cabe, se aplica un factor de compresión a los gaps verticales previos (pasado por `y` desde el layout principal). La prueba usa `drawCondicionesYFirmas` con el `y` real del 000893.
