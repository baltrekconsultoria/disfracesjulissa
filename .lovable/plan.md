# Plan — Garantía múltiple + ajustes PDF de contrato

## 1. Garantía con selección múltiple (máx. 2)

**Regla de negocio:** el cliente puede dejar UNA o DOS garantías combinables. Caso típico: **Documento (DNI/Brevete/Pasaporte/Otro) + Efectivo**. No tiene sentido combinar dos documentos del mismo tipo, así que la regla será: máximo 2 tipos distintos.

**Almacenamiento (sin migración de BD):** se reutilizan las columnas existentes de `alquileres`:
- `garantia_tipo` (text) → almacena CSV con hasta 2 valores, ej. `"dni,efectivo"` o solo `"dni"`.
- `garantia_doc` (text) → número del documento dejado (si aplica DNI/Brevete/Pasaporte/Otro).
- `garantia` (numeric) → monto en S/. del efectivo dejado (si aplica Efectivo).

Esto evita migraciones y mantiene compatibilidad con contratos antiguos (un solo tipo se sigue leyendo igual).

## 2. UI — Paso "Garantía" del Wizard

En `AlquilerWizard.tsx` (paso garantía):
- Reemplazar el `Select` único por un grupo de **toggles/checkboxes** con los 5 tipos (DNI, Brevete, Pasaporte, Efectivo, Otro).
- Validación: mínimo 1, máximo 2 seleccionados (si intenta marcar un 3°, mostrar toast "Máximo 2 garantías").
- Si está marcado un tipo de **documento** → mostrar input "N° de documento" (obligatorio, mayúsculas).
- Si está marcado **Efectivo** → mostrar input "Monto S/." (obligatorio, > 0).
- Al guardar: `garantia_tipo = tiposSeleccionados.join(",")`, `garantia_doc` y `garantia` según corresponda.
- Al cargar un alquiler en modo edición: parsear el CSV para hidratar los toggles.

## 3. UI — `EntregaRecibiDialog.tsx`

Actualizar la detección `esEfectivo` para considerar CSV:
```ts
const tipos = (alquiler?.garantia_tipo ?? "").toLowerCase().split(",").map(s => s.trim());
const esEfectivo = tipos.includes("efectivo");
const tieneDocumento = tipos.some(t => ["dni","brevete","pasaporte","otro"].includes(t));
```
La lógica de "titular de garantía" sigue aplicando solo cuando hay un documento físico de por medio.

## 4. PDF — `ContractPDF.ts`

### 4a. Celda GARANTÍA (drawMontosRow)
Renderizar hasta dos líneas dentro de la celda:
```
GARANTÍA
DNI            S/. 100.00
N° 7894561
```
- Si solo hay 1 tipo: comportamiento actual (etiqueta + detalle).
- Si hay 2 tipos: dos bloques pequeños apilados, con tipografía reducida para que entren en el alto actual de la celda. Formato:
  - Documento → `"<TIPO>  N° <garantia_doc>"`
  - Efectivo → `"EFECTIVO  S/. <garantia>"`

### 4b. Quitar columna ACTIVIDAD / EVENTO
En `drawFechasRow`:
- Eliminar la columna "ACTIVIDAD / EVENTO".
- La fila queda con **2 columnas**: RECOGE (Fecha y Hora) y DEVUELVE (Fecha y Hora), cada una al 50% del ancho.
- Se mantiene el dato `actividad` en BD y en el detalle UI (solo se elimina del PDF). La firma de la función pierde el parámetro `actividad`.

### 4c. MEDIO DE PAGO dentro del recuadro
Actualmente el texto `MEDIO DE PAGO: VISA` se imprime **fuera** del recuadro de montos (flotando alineado a la derecha bajo la caja). Cambio:
- Eliminar el `doc.text(...)` externo.
- Dibujar el medio de pago **dentro** de la caja de montos como una franja inferior delgada (full-width, alto ~6mm) separada por una línea horizontal, con texto centrado o alineado a la izquierda: `MEDIO DE PAGO: VISA`.
- Ajustar la altura total del recuadro `drawMontosRow` para incluir esta franja sin desplazar el resto del layout más de lo necesario; recalcular el `y` de retorno.

## 5. Detalle del Alquiler (`AlquilerDetailDialog.tsx`)

Mostrar la garantía parseando el CSV: una línea por tipo con su detalle (documento N° o monto). Sin cambios funcionales adicionales.

## Archivos a modificar
- `src/components/alquileres/AlquilerWizard.tsx` — UI multi-select garantía + validaciones + persistencia CSV.
- `src/components/alquileres/ContractPDF.ts` — `drawMontosRow` (garantía multi + medio de pago interno), `drawFechasRow` (quitar actividad), llamada en `generarContrato`.
- `src/components/alquileres/EntregaRecibiDialog.tsx` — detección `esEfectivo` sobre CSV.
- `src/components/alquileres/AlquilerDetailDialog.tsx` — render de garantía multi.

## Fuera de alcance
- Migraciones de BD.
- Cambios en el campo `actividad` a nivel de datos (sigue editable y visible en la UI; solo se omite en el PDF).
- Cambios en flujo de firmas ACEPTADO/RECIBÍ.
