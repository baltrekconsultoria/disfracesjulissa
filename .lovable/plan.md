# Firma digital del cliente en Alquileres

Objetivo: antes de generar el contrato definitivo y su PDF, abrir una ventana optimizada para tablet donde el cliente firme con el dedo. La firma se puede borrar y rehacer, se guarda en la base de datos y se incrusta en el PDF del contrato (y en futuras reimpresiones).

## Flujo nuevo

1. Usuario completa el wizard de Alquiler (paso 4) y pulsa **Generar contrato**.
2. En lugar de generar el PDF inmediatamente, se abre el diálogo **Firma del cliente**.
3. Cliente firma con el dedo sobre un canvas grande. Puede:
   - **Borrar** y volver a firmar las veces que quiera.
   - **Cancelar** (vuelve al wizard, sin sellar nada).
   - **Confirmar firma** (se sella el contrato + PDF con la firma).
4. Al confirmar:
   - Se guarda la firma (PNG base64) en `alquileres.firma_cliente` + `firma_cliente_at`.
   - Se ejecuta `useGenerarContrato` (como hoy).
   - Se genera el PDF con la firma incrustada en el bloque "Firma del cliente".
5. En **Reimprimir contrato** desde `AlquilerDetailDialog`, si ya hay firma guardada se reutiliza; si no la hay (contratos antiguos), se imprime con la línea vacía como hoy.

La firma es **obligatoria** solo cuando se sella el contrato definitivo. La proforma sigue sin firma.

## Cambios

### 1. Base de datos (migración)

Tabla `public.alquileres`:
- `firma_cliente text` (data URL `image/png;base64,...`)
- `firma_cliente_at timestamptz`
- `firma_cliente_by uuid` (auth.uid del operador que capturó la firma)

Sin CHECK constraints adicionales; la obligatoriedad se valida en el frontend al sellar el contrato. RLS existente cubre los nuevos campos.

### 2. Componente nuevo `src/components/alquileres/SignaturePad.tsx`

Canvas táctil reutilizable, optimizado para tablet:
- Soporta `pointerdown / pointermove / pointerup` (cubre dedo, lápiz y mouse).
- Trazo suave (quadraticCurveTo entre puntos), grosor 2.5px, color `hsl(var(--foreground))`.
- `touch-action: none` para evitar scroll mientras firma.
- Alto fijo grande (≈ 320px) y ancho 100% del contenedor.
- Línea base punteada y texto "Firme aquí" como placeholder hasta el primer trazo.
- Resize observer: re-escala el canvas conservando trazos en buffer.
- API: `ref.clear()`, `ref.isEmpty()`, `ref.toDataURL()`.

### 3. Componente nuevo `src/components/alquileres/FirmaClienteDialog.tsx`

Dialog modal grande (max-w-3xl, layout vertical):
- Header: "Firma del cliente — Contrato N° XXXXXX".
- Resumen mini del cliente (nombre, DNI) y disfraz (SKU, nombre) para que confirme antes de firmar.
- Texto: "El cliente declara haber leído y aceptado las condiciones del contrato".
- `SignaturePad` grande.
- Botones: **Borrar y volver a firmar** (secundario), **Cancelar** (ghost), **Confirmar firma y generar contrato** (primary, disabled si `isEmpty`).
- En `onConfirm(dataUrl)` el padre dispara guardado + generación de PDF.

### 4. `useAlquileres.ts`

`useGenerarContrato` acepta `firma_cliente: string` opcional y lo persiste junto con `contrato_generado_at`, `firma_cliente_at = now()`, `firma_cliente_by = auth.uid()`.

### 5. `AlquilerWizard.tsx`

- En modo finalize, el botón "Confirmar" del paso 4 ya no llama directo a `generarContrato.mutateAsync`; abre `FirmaClienteDialog`.
- Cuando el diálogo confirma con `dataUrl`:
  1. `await generarContrato.mutateAsync({ id, firma_cliente: dataUrl, ... })`.
  2. `await generarContratoPDFFromAlquiler(alquilerActualizado)` (con la firma).
  3. Cerrar wizard.
- El modo "nuevo contrato sin traslado" (que también sella contrato) sigue el mismo flujo: tras crear el alquiler, abrir el diálogo de firma y luego sellar.
- El modo "nuevo contrato con traslado" sigue generando solo proforma, sin firma.

### 6. `AlquilerDetailDialog.tsx`

- Botón **Generar contrato** (modo "pendiente"): abre el wizard en finalize (sin cambios visibles; el wizard ya pide firma).
- Botón **Reimprimir contrato** (modo "contrato"): solo reimprime el PDF reutilizando `firma_cliente` guardada.
- Añadir botón secundario **Recapturar firma** (visible solo si tiene permiso de edición) que abre `FirmaClienteDialog` standalone para reemplazar la firma y reimprimir.

### 7. `ContractPDF.ts`

`drawFirmas(doc, y, { firmaClienteDataUrl })`:
- Si viene `firmaClienteDataUrl`, dibujar la imagen dentro del recuadro de "Firma del cliente" (ajustando aspecto y centrado), conservando la línea y la etiqueta `DNI:` debajo.
- Si no, mantener el recuadro vacío actual.
- `generarContratoPDFFromAlquiler` lee `alquiler.firma_cliente` y la pasa.
- La proforma NO incluye firma.

## Fuera de alcance

- Firma del representante de la empresa (queda vacía como hoy, salvo que se pida después).
- Firma en recepción/devolución (se podría reutilizar `SignaturePad` luego, pero no en este plan).
- OCR/validación biométrica de la firma.

## Detalles técnicos

- Sin librerías nuevas (no instalamos `react-signature-canvas`); el `SignaturePad` casero es suficiente y evita peso extra.
- Tamaño esperado de la firma: PNG ~5–20 KB en base64; cabe sin problemas en `text`.
- Optimización tablet: el diálogo usa `max-h-[95vh]`, padding reducido en mobile, botones grandes (`size="lg"`), y el canvas ocupa todo el ancho disponible. Recomendar al usuario poner la tablet en horizontal.
