## Problema

En el PDF de Contrato/Proforma el texto largo se desborda y se solapa con celdas vecinas. Caso visible: `ACTIVIDAD / EVENTO` ("LO VA USAR PARA UNA FIESTA CORPORATIVA") pisa la fecha de `RECOGE`. El mismo riesgo existe en `Nombre`, `Dirección`, `Nombre del disfraz / personaje`, piezas largas, y `notas_traslado`.

Causa: varias filas (`drawFechasRow`, `drawAlquilerDeBox`, `drawClienteBox`, `drawDetallesBox`, banner de notas) escriben con `doc.text(value, x, y)` sin `splitTextToSize`, con alturas fijas, y el contenido se sale del ancho de la columna.

## Cambios (solo en `src/components/alquileres/ContractPDF.ts`)

1. **Helper `wrapText(doc, text, maxWidth, fontSize)`** que devuelve líneas + alto necesario, para reutilizar en todas las celdas.

2. **`drawFechasRow` — altura dinámica + wrap**
   - Calcular líneas de `ACTIVIDAD` con `splitTextToSize(value, colW - 6)` a 8.5pt.
   - Para `RECOGE` y `DEVUELVE` el valor es corto (fecha) → 1 línea.
   - Alto de la fila = max(16, 8 + lineas*4 + 4). Líneas verticales de separación se dibujan según el alto calculado.
   - Líneas punteadas debajo de cada línea de texto (no una sola fija).

3. **`drawClienteBox` — altura dinámica**
   - `Nombre`, `Dirección`, `Doc.` con wrap a su ancho de columna.
   - Recalcular `yy` acumulando el alto real de cada fila (no `+= 7` fijo).
   - La pestaña `GARANTÍA` y el recuadro `S/.` se posicionan respecto al `y` inicial y al `yy` final respectivamente.

4. **`drawAlquilerDeBox` — wrap del nombre del disfraz**
   - `Nombre del disfraz / personaje` con `splitTextToSize` al ancho disponible (`W - M - 130 - 3`).
   - Si son 2 líneas, expandir la caja (alto dinámico).
   - SKU también con wrap defensivo.

5. **`drawDetallesBox` — wrap por pieza**
   - Cada pieza con `splitTextToSize(p, W - 2*M - 50)`; recalcular alto acumulando líneas reales en vez de `piezas.length`.

6. **Banner `notas_traslado`** en `generarContratoPDFAsync`
   - Wrap del texto y alto dinámico del rectángulo amarillo.

7. **Paginación defensiva**
   - Antes de `drawCondiciones` y `drawFirmas`, si `y > 240` (contrato) o queda poco espacio para condiciones+firmas, `doc.addPage()` y reiniciar `y = 20`.
   - Mantiene el contrato en una sola página cuando el contenido es corto (caso actual), pero soporta crecimiento sin romper diseño.

8. **Aplicar mismas correcciones a `generarProformaPDFAsync`** (usa los mismos helpers).

## QA

- Regenerar con datos cortos (caso actual) → debe verse igual al preview v3 aprobado.
- Regenerar con textos largos (nombre cliente 60 chars, dirección 80 chars, actividad 120 chars, 12 piezas) → ninguna celda se solapa, todo legible, paginación correcta.

## Fuera de alcance

No se tocan datos, queries, ni `AlquilerWizard.tsx`. Solo el renderizado del PDF.