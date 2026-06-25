## Objetivo
Ajustar el bloque de condiciones y la zona de firmas en `src/components/alquileres/ContractPDF.ts` sin romper el layout de una sola hoja.

## Cambios

### 1. Encabezado del bloque de cláusulas (`drawCondiciones`, líneas 624-657)
- Reemplazar `"CONDICIONES:"` por `"TÉRMINOS Y CONDICIONES"` en rojo, centrado o alineado a la izquierda en una línea propia (font 9 bold).
- Mover `"Sres. Clientes."` a la línea inmediatamente inferior (navy, bold, font 8), alineado a la izquierda en `M`.
- Las 5 cláusulas siguen igual debajo.
- Ajuste fino de espaciados (`cursor += 3.2` para título, `+3.0` para subtítulo) para no añadir alto neto — recuperamos espacio bajando 0.2-0.4 mm en `itemGap` si hiciera falta, garantizando que el bloque ocupa el mismo alto vertical total.

### 2. Nota de conformidad en firmas (`drawFirmas`, líneas 661-779)
- Insertar una línea pequeña centrada entre las cláusulas y las dos cajas de firma, sobre `y` (ej. en `y - 3`):
  - Texto: *"Al firmar, el cliente declara haber leído y aceptado los Términos y Condiciones del presente contrato en señal de conformidad."*
  - Estilo: italic, font 6.8, color `SOFT`, centrado a `W/2`, con `splitTextToSize` para ancho `W - 2*M`.
- Solo 1-2 líneas; se compensa reduciendo en ~2 mm el `y + 26` del footer "¡Gracias por su preferencia!" si fuera necesario, o reduciendo levemente el `itemGap` de cláusulas (0.6 → 0.4).

### 3. Validación de una sola página
- El `cursor` de `drawCondiciones` se devuelve y se usa para posicionar firmas; los ajustes anteriores se compensan entre sí (título queda en 2 líneas como ya estaba "CONDICIONES: Sres. Clientes." que visualmente ocupaba una línea — añadimos 1 línea de subtítulo + 1 línea de nota de conformidad ≈ 5-6 mm extra).
- Para no desbordar la hoja: reducir `itemGap` de cláusulas de `0.6` → `0.3` y `lineH` de `2.7` → `2.6` (recupera ~3 mm en 5 cláusulas multilínea); y bajar `y + 26` del footer a `y + 24`.
- QA: generar un contrato de prueba con 1 disfraz y otro con 3 disfraces y verificar visualmente que sigue en una sola página A4.

## Lo que NO cambia
- Estructura general del PDF, encabezado, tablas de disfraces, datos del cliente, fechas, montos.
- Texto de las 5 cláusulas (`CONTRATO_CLAUSULAS`).
- Lógica de firmas, hooks, generación, base de datos.

## Archivos
- `src/components/alquileres/ContractPDF.ts` — únicas modificaciones.
