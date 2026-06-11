## Problemas en el contrato multi-disfraz

1. **Header**: el número se está pasando como `"000246 · 2 DISFRACES"` y se dibuja en rojo a 15pt en la columna central. Al ser tan ancho, se monta encima del bloque `R.U.C. 20451717368` de la derecha y se ve tachado.
2. **Tabla**: en la fila 2 el QR sale del marco a la derecha. El cálculo `qrSize = min(colW[5]-2, rowH-2)` deja apenas 1mm de margen y, con el borde redondeado de la caja, queda visualmente fuera. Además solo hay que asegurar que escala bien para N filas.

## Cambios (solo presentación)

Archivo único: `src/components/alquileres/ContractPDF.ts`.

### 1. `drawHeader` — soportar subtítulo separado
Agregar parámetro opcional `subtitle?: string` a la firma de `drawHeader` (línea 75). Tras dibujar el número del contrato (`numero` en rojo 15pt en `centerX+7, 24.5`), si viene `subtitle`:

- Dibujarlo en navy 8pt **bold**, en una segunda línea bajo el número, por ejemplo `doc.text(subtitle, centerX, 30, { align: "center" })`.
- Limitar su ancho con `splitTextToSize` al bloque central disponible (`maxCenterX − minCenterX`) y, si fuera multilinea, tomar solo la primera línea con elipsis.
- Como queda dentro de la columna central (no toca W−M ni el rango de la RUC), no se superpone con la derecha.

### 2. `generarContratoPDFFromAlquileres` — pasar subtítulo separado
En la línea 1120 cambiar:

```ts
drawHeader(doc, "CONTRATO", `${numero} · ${N} DISFRACES`, logo, whatsapp);
```

por:

```ts
drawHeader(doc, "CONTRATO", numero, logo, whatsapp, `${N} DISFRACES`);
```

El singular/plural ya funciona porque solo se invoca cuando `N ≥ 2` (con `N === 1` se delega a `generarContratoPDFFromAlquiler` que no recibe subtítulo). Soporta N arbitrario.

### 3. QR dentro del marco
En `measureOrDrawTabla` (línea ~1080):

- `qrSize = Math.min(colW[5] - 3, r.rowH - 3)` (antes `- 2`) → más aire visual a ambos lados.
- Centrado se mantiene con `qx = cellX(5) + (colW[5] - qrSize) / 2` y `qy = ry + (r.rowH - qrSize) / 2`.

Esto garantiza que para N filas el QR siempre quede holgado dentro del borde derecho de la caja.

### 4. Llamadas existentes a `drawHeader`
La otra invocación (línea 804, contrato single) no pasa `subtitle`, así que el parámetro nuevo es opcional y no requiere cambios ahí — el contrato de un solo disfraz queda idéntico.

## Fuera de alcance

No se cambia layout del resto del header (logo, contactos, RUC, líneas), ni el formato de columnas de la tabla, ni el flujo single, ni datos ni hooks.

## Pruebas

1. Regenerar contrato 000246 (2 disfraces) → "CONTRATO" centrado, `000246` en rojo grande, debajo "2 DISFRACES" pequeño y centrado; `R.U.C. 20451717368` intacto a la derecha.
2. Generar contrato con 5+ disfraces → subtítulo dice "5 DISFRACES", no se solapa con RUC.
3. Verificar que cada fila tiene su QR dentro del marco, con margen visible a la derecha del cuadro.
4. Contrato single → header idéntico al actual (sin subtítulo).
