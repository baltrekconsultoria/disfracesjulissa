## Cambios en el wizard de "Nuevo contrato" (módulo Alquileres)

### 1. Campo "Garantía – Tipo" → multi-selección
- Reemplazar el `Select` actual por el componente `MultiSelect` ya existente (`src/components/ui/multi-select.tsx`).
- Opciones: **DNI, Brevete, Pasaporte, Efectivo, Otro**.
- El cliente puede marcar varias (p. ej. DNI + Efectivo).
- Guardar en `alquileres.garantia_tipo` (texto) como lista separada por comas en mayúsculas, ej. `"DNI, EFECTIVO"`.

### 2. Campo "Garantía – N° Documento" → "Monto de garantía (S/)"
- Cambiar la etiqueta a **"Garantía – Monto (S/)"** y el input a numérico (`type="number"`, decimales 0.01, mínimo 0).
- Guardar el valor en la columna numérica `alquileres.garantia` (que hoy está sin uso) en lugar de en `garantia_doc`.
- `garantia_doc` se dejará en `null` (queda como columna heredada, sin romper datos previos).

### 3. PDF de contrato y proforma
- En `ContractPDF.ts` la columna **"SALDO (Garantía)"** ya recibe `garantia_monto` desde `a.garantia`, así que pasará a mostrar el monto ingresado por el usuario sin más cambios.
- En el recuadro del cliente, la línea de documento que hoy hace fallback a `garantia_doc` mostrará únicamente el DNI del cliente (al ya no usarse `garantia_doc`).
- El resto del diseño/orden del PDF se mantiene intacto.

### 4. Pantallas de detalle/validaciones
- `AlquilerDetailDialog`: mostrar `Garantía: <tipos en mayúsculas> – S/ <monto>`.
- Validación del paso del wizard: requerir al menos **un tipo** y un **monto > 0** (en vez de exigir texto en N° documento).

### 5. Sin cambios de esquema
- No se modifican tablas ni RLS: se reutilizan las columnas existentes (`garantia` numérica, `garantia_tipo` texto). No hace falta migración.

### Detalles técnicos
- Archivos a editar:
  - `src/components/alquileres/AlquilerWizard.tsx` (estado del form, UI del paso "Garantía", payload de insert/update, resumen).
  - `src/components/alquileres/AlquilerDetailDialog.tsx` (render del bloque Garantía).
  - `src/components/alquileres/ContractPDF.ts` (quitar fallback a `garantia_doc` en la línea del cliente; `garantia_monto` ya viene de `a.garantia`).
  - `src/hooks/useAlquileres.ts`: ampliar el tipo `GarantiaTipo`/`AlquilerInsert` para aceptar `garantia` (number) y `garantia_tipo` como string libre con múltiples valores; incluir `garantia` en la lista de campos editables (`updateAlquiler`).
