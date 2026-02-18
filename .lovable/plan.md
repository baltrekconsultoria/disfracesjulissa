
## Reemplazar impresion QR en detalle por el dialogo QRLabelPrint

### Problema
El boton "Imprimir QR" en la vista de detalle del disfraz abre una ventana basica con un SVG y formato diferente al que se genera al registrar un disfraz nuevo. Deberia usar el mismo componente `QRLabelPrint` optimizado para la impresora termica 203 dpi.

### Solucion
Modificar `DisfrazDetail.tsx` para que el boton "Imprimir QR" abra el dialogo `QRLabelPrint` en lugar de la ventana emergente actual.

### Cambios en `src/components/inventory/DisfrazDetail.tsx`

1. **Importar** `QRLabelPrint` desde `./QRLabelPrint`
2. **Agregar estado** `showQRLabel` (boolean) para controlar la apertura del dialogo
3. **Eliminar** la funcion `handlePrint()` completa (lineas 89-127) que genera la ventana emergente basica
4. **Eliminar** el `useRef` de `qrRef` y el div que contiene el `QRCodeSVG` en el header (ya no se necesita renderizar el QR inline para capturarlo)
5. **Cambiar** el boton "Imprimir QR" para que haga `setShowQRLabel(true)` en lugar de llamar a `handlePrint()`
6. **Agregar** el componente `<QRLabelPrint>` al final del JSX, pasandole `disfrazId`, `sku` y `nombre`
7. **Mantener** el QR mini en el header del detalle como referencia visual (usando `QRCodeSVG` directamente, sin ref)

### Resultado
- Al hacer click en "Imprimir QR" desde el detalle, se abrira exactamente el mismo dialogo que aparece al finalizar el registro
- Con las mismas opciones: PNG, PDF, e Imprimir, optimizadas para la impresora termica 3NSTAR 203 dpi
