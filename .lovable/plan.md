## Objetivo

Añadir un código QR del disfraz dentro del bloque **ALQUILER DE:** del PDF de Contrato (y también de Proforma para mantener consistencia), sin alterar el orden ni el diseño actual. El QR codifica el UUID del disfraz, conforme a la estrategia QR ya establecida (inmutable, escaneable por el app).

## Cambios

### 1. Dependencia
- Instalar `qrcode` (genera `dataURL` PNG embebible en jsPDF). `qrcode.react` no sirve fuera del DOM.

### 2. `src/components/alquileres/ContractPDF.ts`

**a) Tipos**
- `ContractData`: agregar campo opcional `disfraz_id?: string | null`.
- `baseFromAlquiler` ya recibe `a.disfraz_id`; propagarlo al objeto retornado.

**b) Generar QR**
- Helper `async function makeQRDataUrl(uuid: string): Promise<string | null>`:
  - Usa `QRCode.toDataURL(uuid, { errorCorrectionLevel: 'M', margin: 1, width: 256 })`.
  - Retorna `null` si no hay uuid o falla.
- En `generarContratoPDFAsync` y `generarProformaPDFAsync`: generar `qrDataUrl` en paralelo con `loadAsset` y pasarlo a `drawAlquilerDeBox`.

**c) `drawAlquilerDeBox(doc, y, sku, nombre, qrDataUrl?)`**
- Reservar una columna QR de **20mm** a la derecha del box (cuadrado 18×18mm centrado verticalmente).
- Recalcular `nombreValW` restando `qrSlot = qrDataUrl ? 22 : 0` para que el texto del nombre no se cruce con el QR.
- Asegurar altura mínima del box ≥ 24mm cuando hay QR (para que el QR no se salga).
- Dibujar el QR con `doc.addImage(qrDataUrl, "PNG", W - M - 21, y + (H - 18) / 2, 18, 18, undefined, "FAST")` solo si existe.
- Etiqueta pequeña "QR DISFRAZ" en 6pt gris debajo del cuadro (opcional, si entra).

**d) Sin cambios** en `drawDetallesBox`, condiciones, firmas, fechas ni montos. El orden vertical del documento permanece idéntico.

### 3. Verificación
- Probar Contrato con disfraz que tenga nombre largo (que el wrap del nombre respete el espacio del QR).
- Verificar que la Proforma siga viéndose igual con QR añadido.
- Confirmar que escanear el QR retorna el UUID esperado y resuelve al disfraz vía los parsers existentes.

## Detalles técnicos

```ts
import QRCode from "qrcode";

async function makeQRDataUrl(uuid?: string | null) {
  if (!uuid) return null;
  try {
    return await QRCode.toDataURL(uuid, { errorCorrectionLevel: "M", margin: 1, width: 256 });
  } catch { return null; }
}
```

El QR se ubica dentro del box existente (no añade altura nueva al documento salvo el mínimo de 24mm, que ya suele cumplirse). No afecta `drawDetallesBox` ni el resto del layout.
