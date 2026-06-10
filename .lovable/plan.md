## Cambios en `src/components/alquileres/ContractPDF.ts`

### 1. Quitar el recuadro "S/." del bloque DATOS DEL CLIENTE
En `drawClienteBox` (líneas ~275-282) se pinta un label "S/." con un `roundedRect` vacío junto a "Fecha:". Es residual y confunde porque el monto real ya aparece en la fila TOTAL/A CUENTA/RESTA/GARANTÍA.

**Acción:** eliminar las líneas que dibujan "S/." y el `roundedRect`. La fila queda solo con la fecha.

### 2. Mostrar tipo y número de documento en la columna GARANTÍA
Hoy la columna "GARANTÍA" en `drawMontosRow` solo muestra un monto S/. Los campos `garantia_tipo` (`dni` | `brevete` | `pasaporte` | `efectivo` | `otro`) y `garantia_doc` ya viajan en `ContractData` y se llenan en `baseFromAlquiler`, pero nunca se imprimen.

Importante: el número de documento aplica a **cualquier** documento físico dejado en garantía — DNI, brevete o pasaporte (no solo DNI).

**Acción:**
- Extender la firma de `drawMontosRow` para recibir `garantia_tipo` y `garantia_doc`.
- Reemplazar el valor de la columna GARANTÍA por un bloque de 2 líneas:
  - **Línea 1 (tipo, rojo bold):** etiqueta legible según `garantia_tipo`:
    - `dni` → "DNI"
    - `brevete` → "BREVETE"
    - `pasaporte` → "PASAPORTE"
    - `efectivo` → "EFECTIVO"
    - `otro` → "OTRO"
    - sin tipo → "—"
  - **Línea 2 (detalle, texto normal):**
    - Si el tipo es documento físico (`dni` / `brevete` / `pasaporte` / `otro`) → `N° {garantia_doc}` (o `N° —` si vacío).
    - Si el tipo es `efectivo` → monto formateado `S/ XX.XX` desde `garantia_monto`.
    - Sin tipo (compatibilidad) → mostrar el monto como hoy.
- Subir la altura `H` de la fila de 18 → 22 mm para que las 2 líneas no choquen con los separadores verticales.
- Actualizar las 3 llamadas a `drawMontosRow` (en `generarContratoPDFAsync`, `generarProformaPDFAsync` y `generarContratoPDFFromAlquileres`) para pasar `c.garantia_tipo` y `c.garantia_doc`.

### Sin tocar
Hooks, esquema DB, wizard, firmas, otras secciones del PDF.

### QA visual
Generar 3 contratos de prueba y verificar con `pdftoppm`:
1. Garantía DNI con número → muestra `DNI` / `N° 12345678`.
2. Garantía BREVETE con número → muestra `BREVETE` / `N° Q1234567`.
3. Garantía EFECTIVO con monto → muestra `EFECTIVO` / `S/ 50.00`.
Y confirmar que ya no aparece el recuadro "S/." junto a la fecha en DATOS DEL CLIENTE.
