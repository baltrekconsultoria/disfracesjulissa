## Ajustar texto de conformidad en el PDF del contrato

### Problema
El texto *"Al firmar, el cliente declara haber leído y aceptado los Términos y Condiciones..."* está ubicado actualmente sobre las firmas, en color gris cursiva. El usuario lo quiere:
1. Justo debajo del punto 5 de las cláusulas.
2. En **negro negrita** (sin cursiva).

### Cambios

**1. `drawCondiciones` (`ContractPDF.ts`)**
- Al finalizar el bucle de cláusulas, insertar el texto de conformidad.
- Estilo: `TEXT` (negro), fuente `helvetica` **bold**, tamaño 6.8, centrado.
- Ajustar el retorno del cursor para incluir la altura del nuevo bloque.

**2. `drawFirmas` (`ContractPDF.ts`)**
- Eliminar el bloque de nota de conformidad que actualmente se dibuja en `y - 5` (gris, cursiva).
- Con esto se libera ~5 mm de espacio justo arriba de las líneas de firma, compensando el desplazamiento causado por mover el texto al bloque de condiciones.

**3. Verificación de una sola hoja**
- Tras el ajuste, generar un contrato de prueba (1 disfraz y 3 disfraces) para confirmar visualmente que todo el contenido sigue cabiendo en una sola página A4.
- Si el desplazamiento neto rompiera el límite de página, se reducirá levemente el `itemGap` entre cláusulas o el offset de llamada a `drawFirmas`.

### Archivos a modificar
- `src/components/alquileres/ContractPDF.ts` únicamente.