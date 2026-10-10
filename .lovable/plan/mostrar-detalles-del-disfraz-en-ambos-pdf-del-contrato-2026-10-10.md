# Mostrar “Detalles del disfraz” en ambos PDF del contrato

## Resultado esperado
El texto escrito en **Alquileres → Nuevo contrato → Paso 3 de 4 → Detalles del disfraz** aparecerá dentro de la sección **DETALLES** del contrato, inmediatamente debajo de la lista de piezas y accesorios, tanto en:

- PDF **ACEPTADO** (reserva/contrato inicial).
- PDF **RECIBÍ** (entrega del disfraz).

Ejemplo confirmado: `PRUEBA DE TEXTO` ocupará el espacio señalado en la captura, sin reemplazar ni ocultar las piezas.

## Implementación
1. Conectar el campo `detalles` que ya se guarda con la información usada para construir el PDF.
2. Ajustar la sección **DETALLES** para mostrar, en este orden:
   - piezas y accesorios;
   - texto adicional de “Detalles del disfraz”, solo cuando exista.
3. Calcular automáticamente la altura necesaria para textos de varias líneas, respetando saltos de línea y evitando cortes o superposiciones con TOTAL, PAGADO, SALDO y GARANTÍA.
4. Mantener el mismo contenido en las dos generaciones del PDF, porque ACEPTADO y RECIBÍ usan la misma fuente del contrato.
5. En contratos con varios disfraces, conservar la tabla actual y añadir el detalle del contrato de forma visible debajo de ella, sin duplicarlo por cada fila.

## Pruebas y verificación
- Prueba automática: detalle corto como `PRUEBA DE TEXTO` aparece en el PDF.
- Prueba automática: campo vacío no deja una etiqueta ni un espacio innecesario.
- Prueba automática: conserva mayúsculas, acentos, números y saltos de línea.
- Prueba automática: texto largo se divide correctamente y no invade el bloque siguiente.
- Prueba automática: contrato con varios disfraces muestra el detalle una sola vez.
- Verificar los dos momentos: PDF ACEPTADO y PDF RECIBÍ contienen el mismo detalle guardado.
- Ejecutar todas las pruebas relacionadas, la revisión de tipos y la compilación completa.
- Generar PDF de muestra y revisarlo visualmente página por página, corrigiendo cualquier texto cortado, desalineado o superpuesto. Se informarán los problemas encontrados y cómo se resolvieron.

## No se modificará
- El campo ni la forma en que el usuario completa el paso 3.
- Piezas, precios, pagos, garantía, fechas, términos ni firmas.
- Datos de contratos existentes.
- Integración con Kommo, WhatsApp, colas o etapas.
- Despliegue o publicación.

## Detalle técnico
El cambio se concentrará en el generador único de contratos. `detalles` ya existe en los registros y en la lectura para PDF, pero actualmente no se transfiere al contenido dibujado. Se incorporará al modelo del documento y al cálculo dinámico de altura para los formatos de uno y varios disfraces.
