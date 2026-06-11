## Problema

En el PDF multi-disfraz del contrato (ver imagen del N° 000244), la tabla se ve "desordenada" porque:

1. **Alineación vertical inconsistente entre columnas.** Dentro de una misma fila, `#` y `TALLA` se dibujan centrados verticalmente, pero `SKU`, `DISFRAZ` y `PIEZAS` se dibujan pegados al borde superior. Cuando el nombre ocupa 2 líneas (ej. "PRUEBAS PRUEBAS PRUEBAS 2026"), el SKU y las piezas quedan arriba mientras el `#` y la `TALLA` quedan al medio → visualmente las líneas no "se alinean".
2. **Duplicación de talla en el nombre.** El campo "DISFRAZ / PERSONAJE" muestra `PRUEBAS PRUEBAS 01 (Talla 12)` aunque ya existe la columna `TALLA`. Eso fuerza wraps innecesarios y agrava el desorden.
3. **Padding vertical mínimo (`padY = 1.8`)** hace que las filas con texto multilinea se vean apretadas contra los bordes superior/inferior.

## Cambios (solo presentación, no toca lógica ni datos)

Archivo único: `src/components/alquileres/ContractPDF.ts`, función `measureOrDrawTabla` (~líneas 947-1079) y armado de `items` (~línea 1115).

### 1. Centrar verticalmente los bloques de texto multilinea
Calcular el `startY` de cada bloque (SKU, NOMBRE, PIEZAS) según el número real de líneas que ocupa, de forma que queden centrados dentro de `rowH` — igual que ya hacen `#` y `TALLA`. Fórmula:

```
const blockH = lines.length * lineH;
const startY = ry + (rowH - blockH) / 2 + lineH - 0.6;
```

Aplicar a las tres columnas. Resultado: en una fila con texto de 2 líneas, las 2 líneas quedan centradas verticalmente, alineadas con el `#` y la `TALLA`.

### 2. Quitar el sufijo " (Talla X)" del nombre cuando se construye `items`
En la construcción de `items` (~línea 1115), usar el `nombre` original del disfraz sin el sufijo de talla, ya que esa información ya tiene su propia columna. Algo como:

```ts
nombre: b.nombre_disfraz.replace(/\s*\(Talla\s+[^)]+\)\s*$/i, ""),
```

Esto evita que nombres como "PRUEBAS PRUEBAS 01" hagan wrap a 2 líneas innecesariamente.

### 3. Más respiro vertical
- `padY`: `1.8 → 2.4`
- `minRowH`: `14 → 15` (mantiene espacio cómodo para el QR y evita filas pegadas).

Sin cambiar tamaños de fuente ni columnas — el algoritmo de auto-ajuste (`configs`) sigue eligiendo el tamaño que entre en una página.

## Fuera de alcance

- No se modifica el header, datos del cliente, montos, garantía, fechas, condiciones, firmas, ni el flujo de un solo disfraz.
- No se cambian las columnas, ni sus anchos, ni la paleta.
- No se tocan datos, hooks ni migraciones.

## Pruebas

1. Generar el contrato 000244 (2 disfraces, uno con nombre largo) y verificar que SKU, nombre y piezas queden centrados verticalmente y alineados con `#` y `TALLA`.
2. Generar un contrato con 5+ disfraces para confirmar que el auto-ajuste sigue cabiendo en una sola hoja.
3. Generar un contrato single → debe quedar idéntico al actual (la función `generarContratoPDFFromAlquiler` no se modifica).
4. Confirmar que el QR sigue centrado y visible en cada fila.
