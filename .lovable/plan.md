## Contexto

Hoy el flujo multi-disfraz ya existe a nivel de datos: `useCreateAlquilerGrupo` crea **N filas en `alquileres`** compartiendo el mismo `numero_contrato`, una por disfraz. Recepción, Lavandería, Taller e Inventario ya operan **por fila (`alquiler_id` → `disfraz_id`)**, por lo que cada disfraz fluye independiente por su propia inspección, lavado, reparación y reingreso a inventario. Eso se conserva — es lo correcto operativamente.

El problema visible está en el **PDF del contrato**: `generarContratoPDFFromAlquileres` genera **una hoja por disfraz** (`doc.addPage()` por cada uno). El usuario quiere que cuando un contrato tenga más de un disfraz, **todos aparezcan ordenados en una sola hoja**.

## Objetivo

Cuando un contrato N° tiene 2+ disfraces:

1. **Un solo PDF, una sola hoja A4**, con la lista completa de disfraces bien ordenada.
2. Mantener intactos los bloques únicos del contrato (cliente, fechas, montos/garantía, condiciones, firmas Aceptado/Recibí).
3. Garantizar que el flujo posterior por Recepción → Lavandería → Taller → Inventario siga funcionando para cada disfraz por separado (ya lo hace).

## Cambios

### 1. PDF — nuevo layout multi-disfraz en una sola página
**Archivo:** `src/components/alquileres/ContractPDF.ts`

Reescribir `generarContratoPDFFromAlquileres` para que cuando `rows.length > 1`:

- **Header** una sola vez con `numero_contrato` y badge `(N disfraces)`.
- **Bloque CLIENTE** una sola vez.
- **Reemplazar `drawAlquilerDeBox` + `drawDetallesBox`** por un nuevo `drawDisfracesTabla(doc, y, items)` que dibuja una tabla compacta:

  ```text
  ┌────┬─────────┬──────────────────────────────┬───────┬──────────────────────────┬────┐
  │ #  │ SKU     │ DISFRAZ / PERSONAJE          │ TALLA │ PIEZAS INCLUIDAS         │ QR │
  ├────┼─────────┼──────────────────────────────┼───────┼──────────────────────────┼────┤
  │ 1  │ DJ-0001 │ BATMAN ADULTO                │  L    │ Capa, máscara, cinturón… │ ▣  │
  │ 2  │ DJ-0042 │ CATWOMAN                     │  M    │ Traje, antifaz, látigo   │ ▣  │
  └────┴─────────┴──────────────────────────────┴───────┴──────────────────────────┴────┘
  ```

  - Cabecera navy + filas alternadas (zebra suave) para legibilidad.
  - **Piezas resumidas** en una sola celda multilinea (`splitTextToSize`, joins con `, `), con clamp a 3 líneas máx y "…" si excede.
  - **QR pequeño** (12 mm) por fila, codificando el `disfraz_id` (ya soportado).
  - **Alto de fila dinámico** según el número de líneas de la celda PIEZAS.
- **MONTOS / GARANTÍA / FECHAS / CONDICIONES / FIRMAS** una sola vez al pie (idéntico a hoy).

### 2. Ajuste para que todo entre en una hoja
Presupuesto vertical útil ≈ 200 mm tras header/cliente/montos/fechas/condiciones/firmas. Reglas:

- Si caben todas las filas (alto acumulado ≤ presupuesto) → render normal.
- Si NO caben, aplicar en cascada:
  1. Reducir piezas mostradas por fila (de 3 → 2 → 1 línea, con "…").
  2. Si aún no entra: reducir font de la tabla 8.5 → 8 → 7.5.
  3. Último recurso (≥ ~15 disfraces): omitir piezas (mostrar solo cuenta `"12 piezas"`) y dejar tabla mínima.
- Las cláusulas (`drawCondiciones`) se mantienen completas — son legales.

### 3. Encabezado del PDF
Cambiar `(Disfraz X de N)` por badge en el header: `N° xxxxx · N DISFRACES`. Una sola página, el badge se imprime una vez.

### 4. Sin cambios en
- `useAlquileres.ts` — `useCreateAlquilerGrupo` ya inserta N filas con el mismo `numero_contrato`.
- `useDevolucionAlquiler` — opera por `alquiler_id`/`disfraz_id` (cada fila se devuelve sola). Recepción ya muestra cada disfraz como tarjeta separada.
- Lavandería, Taller — ya consumen por `disfraz_id`, ningún ajuste.
- Inventario — los estados de cada disfraz se actualizan por sus propios triggers/movimientos.
- DB / RLS / edge functions.

### 5. Llamadas al PDF
Verificar todos los call-sites del PDF y enrutarlos a la versión multi cuando corresponda:

- `src/pages/Alquileres.tsx`
- `src/components/alquileres/AlquilerWizard.tsx`
- `src/components/alquileres/AlquilerDetailDialog.tsx`
- `src/components/alquileres/EntregaRecibiDialog.tsx`

Patrón: al imprimir un contrato, agrupar `alquileres.filter(a => a.numero_contrato === numero)` y llamar `generarContratoPDFFromAlquileres(rows)`. Si solo hay 1 fila, delega a la versión single (comportamiento actual).

## Pruebas (manuales en preview)

Caso 1 — Multi-disfraz pequeño (2-3 disfraces)
- Crear alquiler con 3 disfraces (talla y piezas distintas) en `AlquilerWizard`.
- Imprimir contrato desde `AlquilerDetailDialog`. **Verificar:** una sola hoja, los 3 listados en orden 1/2/3, QR por fila, montos/garantía/firmas únicos al pie.

Caso 2 — Multi-disfraz mediano (6-8 disfraces con piezas largas)
- Verificar que las piezas se recortan antes que el contenido se desborde. La tabla cabe en la hoja.

Caso 3 — Single disfraz (regresión)
- Crear alquiler con 1 solo disfraz. PDF debe verse **idéntico al actual** (delegación a `generarContratoPDFFromAlquiler`).

Caso 4 — Flujo multi-disfraz por estaciones
- Pasar el contrato del Caso 1 por: Recepción (devolver disfraz 1 con daños) → Lavandería (orden auto-creada solo para disfraz 1) → Taller → Inventario.
- **Verificar:** disfraces 2 y 3 siguen en estado alquilado/devuelto independiente; cada uno genera su propia orden de lavandería y movimientos cuando se devuelve.

Caso 5 — Firma RECIBÍ y garantía (regresión del trabajo anterior)
- Firmar RECIBÍ con garantía DNI + EFECTIVO. Volver a imprimir el PDF: el bloque GARANTÍA muestra ambos correctamente con el nuevo layout multi (que reusa el mismo `drawMontosRow`).

Caso 6 — Inspección visual del PDF
- Convertir el PDF a imagen y revisar: sin texto pegado al borde, sin solapes, sin filas cortadas, QR legibles, todo en una hoja.

## Fuera de alcance

- Cambios al flujo de Recepción/Lavandería/Taller/Inventario (ya soportan multi-disfraz por diseño).
- Cambios en DB / schema / RLS.
- Otros bloques del PDF (cliente, condiciones, firmas).
