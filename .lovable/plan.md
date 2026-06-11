## Diagnóstico

Archivo único afectado: `src/components/alquileres/ContractPDF.ts`.

### 1. Header desordenado ("N°  000246" + "2 DISFRACES")
Hoy en `drawHeader`:
- `"N°"` se dibuja en `centerX - 18, 24` (11pt navy).
- `numero` se dibuja en `centerX + 7, 24.5` (15pt rojo) con `align` por defecto (left).
- `subtitle` se dibuja centrado en `centerX, 30.5`.

Problemas visibles:
- Hay un hueco grande y arbitrario entre `N°` y el número porque las posiciones están fijas con offsets mágicos (`-18`, `+7`) que no consideran el ancho real del texto.
- El número usa anclaje izquierdo, así que el conjunto `"N°  000246"` no queda centrado bajo `CONTRATO`, queda corrido a la derecha.
- El subtítulo sí se centra en `centerX`, pero como el número está desplazado a la derecha, "2 DISFRACES" parece desalineado respecto a `000246`.

### 2. Tabla multi-disfraz con marco "mal hecho" / QR fuera
En `measureOrDrawTabla`:
- La caja exterior es `roundedBox` con radio `1.5`.
- Los separadores verticales por columna se dibujan de `ry` a `ry + r.rowH` con `cellX(k)` partiendo de `M`. En la primera y última fila esto se monta sobre la curva de la esquina redondeada, haciendo que el "marco" se vea quebrado en el ángulo superior/inferior derecho (sobre todo la línea entre PIEZAS y QR).
- El separador horizontal entre filas se dibuja de `M` a `M + totalW`, tocando también la curvatura lateral.
- El QR usa `qrSize = min(colW[5] - 3, rowH - 3)` y se centra; con `colW[5] = 14` y rowH ≈ filaMulti, queda pegado al borde derecho redondeado y "se sale" visualmente (es lo que muestra el segundo adjunto).

## Cambios propuestos (solo presentación, mismo archivo)

### A. `drawHeader` — agrupar "N° 000246" como una sola unidad centrada
Reemplazar las líneas 146–160 por un bloque que:
1. Calcule el ancho del par `"N°"` (11pt bold navy) + gap fijo de 3mm + `numero` (15pt bold rojo).
2. Dibuje ambos como un único grupo centrado en `centerX`, con `numero` alineado a la izquierda justo después de `"N°"`, ambos compartiendo baseline `y = 24.5`.
3. El subtítulo (`"N DISFRACES"`) se mantiene centrado en `centerX`, baseline `y = 30`, navy 8pt bold, recortado por `splitTextToSize` al ancho disponible `(maxCenterX - minCenterX) + titleWidth - 4`.

Pseudocódigo:
```ts
doc.setFont("helvetica","bold"); doc.setFontSize(11);
const labelW = doc.getTextWidth("N°");
doc.setFontSize(15);
const numW = doc.getTextWidth(numero);
const gap = 3;
const totalW = labelW + gap + numW;
const startX = centerX - totalW / 2;

doc.setFontSize(11); setText(doc, NAVY);
doc.text("N°", startX, 24.5);
doc.setFontSize(15); setText(doc, RED);
doc.text(numero, startX + labelW + gap, 24.5);
```

Resultado: `N° 000246` queda perfectamente centrado bajo `CONTRATO`, sin huecos, y `2 DISFRACES` directamente debajo en el mismo eje vertical.

### B. `measureOrDrawTabla` — marco limpio + QR dentro del cuadro
1. **Insets para separadores**: definir `const R = 1.5` (radio de la caja). Los separadores verticales y horizontales internos se dibujan acortados:
   - Verticales: `doc.line(sx, ry + (esPrimeraFila ? R*0.4 : 0), sx, ry + r.rowH - (esUltimaFila ? R*0.4 : 0))`.
   - Horizontales internos: `doc.line(M + 0.3, ry + r.rowH, M + totalW - 0.3, ry + r.rowH)`.
   Esto evita que las líneas crucen las curvas redondeadas.

2. **Columna QR más holgada y QR claramente adentro**:
   - Ampliar `colW[5]` de `14` a `16` y descontar esos 2mm de `colW[4]` (PIEZAS) recalculando como hoy: `colW[4] = totalW - sum(otros)`.
   - `qrSize = Math.min(colW[5] - 4, r.rowH - 4)` (antes `-3`).
   - Centrado se mantiene: `qx = cellX(5) + (colW[5] - qrSize)/2`, `qy = ry + (r.rowH - qrSize)/2`. Como además los separadores verticales ya no tocan la curva, el QR queda dentro del marco con margen visible para cualquier N de filas.

3. **Header de la tabla**: el `doc.rect(M, y, totalW, headerH, "F")` actualmente pinta hasta los bordes; al estar dentro de la caja redondeada queda bien, no se cambia. Solo se asegura que la línea inferior del header (la primera horizontal interna) use el inset de 0.3mm igual que las demás.

### C. Sin cambios fuera de eso
- No se tocan datos, hooks, layout del logo/RUC, columnas distintas a QR/PIEZAS, ni el flujo single-disfraz.
- La firma `drawHeader(... subtitle?)` no cambia, así que la llamada single (`drawHeader(doc, "CONTRATO", numero, logo, whatsapp)` sin subtítulo) sigue igual.

## Pruebas

1. Regenerar contrato 000246 (2 disfraces): `N° 000246` perfectamente centrado bajo `CONTRATO`; `2 DISFRACES` centrado justo debajo; R.U.C. intacto.
2. Generar contrato con 5+ disfraces: el marco de la tabla se ve continuo, sin líneas cortando la curva; cada QR queda dentro de la caja con margen visible a derecha e izquierda.
3. Contrato single-disfraz: header idéntico al actual (sin subtítulo).
4. Contrato con número largo (p.ej. `000999999`): el grupo `N° + número` sigue centrado y no invade R.U.C.

## Fuera de alcance

Logo, contactos, R.U.C., columnas no-QR, single-disfraz, datos, hooks, migraciones, business logic.
