
## Optimizar Etiquetas QR para Impresora Termica 3NSTAR L TT 334 (203 dpi)

### Resumen
Redisenar el componente `QRLabelPrint` para generar etiquetas QR optimizadas para la impresora termica 3NSTAR L TT 334 a 203 dpi, con exportacion PNG y PDF, impresion individual y en lote, y texto legible debajo del QR.

### Cambios de diseno de la etiqueta

**Dimensiones fisicas:**
- Etiqueta: ~50mm x 43mm (ancho x alto) para acomodar QR de 35mm + texto + quiet zone
- QR: 35mm x 35mm (3.5cm x 3.5cm)
- Quiet zone: 4mm minimo alrededor del QR
- Texto del SKU debajo del QR, centrado

**Parametros del QR:**
- Nivel de correccion de error: "H" (alto, 30% de recuperacion)
- Tamaño en pixeles a 203 dpi: 35mm = ~280px (203 dpi * 35mm / 25.4)
- Codifica solo el UUID del disfraz
- Quiet zone incluida (4 modulos minimo)

**Layout de la etiqueta (vertical):**
```text
+---------------------------+
|        (quiet zone)       |
|   +-------------------+   |
|   |                   |   |
|   |     QR CODE       |   |
|   |   35mm x 35mm     |   |
|   |                   |   |
|   +-------------------+   |
|        (quiet zone)       |
|       DJ-000052           |
|     HOMBRE ARANA          |
+---------------------------+
```

### Funcionalidades nuevas

1. **Exportar PNG** - Genera un Canvas a 203 dpi con el QR + texto, descarga como PNG
2. **Exportar PDF** - Genera un PDF con la etiqueta usando jsPDF (se agregara como dependencia)
3. **Impresion directa** - Abre ventana de impresion con las dimensiones correctas para la impresora
4. **Preview mejorado** - Muestra la etiqueta con el nuevo layout vertical en el dialogo

### Archivos a modificar

**`src/components/inventory/QRLabelPrint.tsx`** (reescritura completa)
- Cambiar layout de horizontal a vertical: QR arriba, texto debajo
- Usar `QRCodeCanvas` en lugar de `QRCodeSVG` para facilitar exportacion PNG
- Nivel de correccion "H" en lugar de "M"
- Tamaño del QR: 280px (equivalente a 35mm a 203 dpi)
- Quiet zone de 4mm (~32px a 203 dpi)
- Funcion `exportPNG()`: renderiza un canvas off-screen a 203 dpi y descarga
- Funcion `exportPDF()`: usa jsPDF para crear PDF con la etiqueta a tamaño real
- Funcion `handlePrint()`: actualizar la ventana de impresion con el nuevo layout y dimensiones
- Botones: "Cerrar", "Descargar PNG", "Descargar PDF", "Imprimir"
- Texto informativo actualizado: "Optimizado para impresora termica 203 dpi"

### Dependencia nueva
- **jsPDF** (`jspdf`): para generar archivos PDF con la etiqueta. Libreria ligera y sin dependencias adicionales.

### Calculo de pixeles a 203 dpi
- 35mm QR = 280px
- 4mm quiet zone = 32px
- Ancho total etiqueta: 280 + 64 (quiet zones) = 344px (~43mm)
- Alto total: 280 (QR) + 64 (quiet zones) + ~60px (texto) = ~404px (~50mm)

### Detalle tecnico

**Generacion PNG a 203 dpi:**
- Crear un `<canvas>` off-screen con dimensiones exactas en pixeles para 203 dpi
- Dibujar fondo blanco, QR desde el canvas de qrcode.react, y texto con font monospace
- Usar `canvas.toBlob()` para descargar como PNG

**Generacion PDF:**
- Crear documento jsPDF con tamaño de pagina personalizado (43mm x 50mm)
- Insertar imagen del canvas como PNG dentro del PDF
- Descargar automaticamente

**Impresion termica:**
- La ventana de impresion usara `@page { size: 43mm 50mm; margin: 0; }`
- Layout vertical con QR centrado y texto debajo
- Fuente monospace para el SKU, sans-serif para el nombre
