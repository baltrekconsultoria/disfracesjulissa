## Cambios al PDF del contrato (`src/components/alquileres/ContractPDF.ts`)

### 1. Etiqueta del recuadro superior del cliente
- En `drawClienteBox`, reemplazar el texto del tab navy "GARANTÍA" por **"DATOS DEL CLIENTE"**.
- Ampliar el ancho del tab (de 56mm a ~70mm) para acomodar el texto más largo, manteniéndolo alineado al borde derecho del recuadro (mismo lado actual).

### 2. Fila inferior de montos
- En `drawMontosRow`, reemplazar la cuarta columna:
  - Label actual: `"SALDO"` + sublabel `"(Garantía)"`
  - Nuevo: solo `"GARANTÍA"` (sin sublabel), centrado igual que TOTAL / A CUENTA / RESTA.

### 3. Fechas de recoge / devuelve incorrectas (bug de zona horaria)
**Causa:** el wizard guarda las fechas con `new Date("YYYY-MM-DD").toISOString()`, lo que las interpreta como UTC medianoche. Al formatear con `toLocaleDateString("es-PE")` (UTC-5), Perú las muestra como el día anterior.

**Fix:** crear un helper `fmtFechaSeleccionada` que extraiga directamente la parte `YYYY-MM-DD` del ISO (sin conversión de TZ) y la renderice como `dd/MM/yyyy`. Usarlo en `drawFechasRow` para RECOGE y DEVUELVE. La fecha del recuadro de cliente (`drawClienteBox`) sigue usando `fmt` actual ya que viene de `created_at` con hora real.

### 4. Fecha y hora de firma del cliente bajo la firma
- Extender `ContractData` con campo opcional `firma_cliente_at?: string | null`.
- Extender `AlquilerForPDF` con `firma_cliente_at?: string | null` y propagarlo en `baseFromAlquiler`.
- En `drawFirmas`, recibir `firmaClienteAt`. Si existe **y** hay imagen de firma, dibujar bajo la línea izquierda ("Aceptado"), debajo del DNI, una línea en gris pequeña:
  - `"Firmado: dd/MM/yyyy HH:mm"` (formato es-PE 24h, hora local Perú).
- No afecta a la proforma (no tiene firma).

### Criterios de éxito
- El tab del recuadro superior dice "DATOS DEL CLIENTE".
- La cuarta columna de la fila de montos dice "GARANTÍA".
- Las fechas RECOGE y DEVUELVE coinciden exactamente con las seleccionadas en el wizard.
- Bajo la firma del cliente aparece la fecha y hora exacta del firmado.