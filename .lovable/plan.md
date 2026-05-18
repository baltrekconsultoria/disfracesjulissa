## Contexto y evaluación

Hoy cada disfraz en `disfraces` es **una unidad física única** con su propio:
- `id` (UUID) y `sku` (DJ-000000) inmutables
- QR físico vinculado al UUID (memoria: `qr-immutability`)
- `estado_alquiler`, `condicion_general`, `ubicacion_id`
- Historial individual: `alquileres`, `movimientos`, `ordenes_lavanderia`, `ordenes_taller`, `audit_log`, `piezas`

Esto es **lo correcto** para trazabilidad: cada prenda física se mueve, se alquila, se lava y se repara de forma independiente. Hay incluso un índice único parcial `Nombre + Categoría + Talla` que hoy **impide** tener duplicados activos.

### Dos formas posibles de "cantidad" — solo una preserva la trazabilidad

**Opción A — Campo `cantidad` (número) en `disfraces`** ❌ NO recomendado
- Rompe el modelo: una sola fila con cantidad=5 no puede estar simultáneamente "alquilada (2)", "en lavandería (1)" y "disponible (2)".
- Rompe QR inmutable: 5 unidades físicas no pueden compartir un solo QR/SKU.
- Rompe alquileres, movimientos, taller, lavandería, auditoría: todos referencian `disfraz_id` único.
- Sería un campo "decorativo" sin trazabilidad real.

**Opción B — Cantidad como multiplicador en el Alta** ✅ Recomendado
- En el formulario "Nuevo Disfraz" se agrega un campo **"Cantidad de unidades"** (default 1, rango 1–50).
- Al guardar, se crean **N filas independientes** en `disfraces`, cada una con su propio SKU autoincremental (DJ-000123, DJ-000124, …), su propio UUID y su propio QR.
- Las N unidades comparten: nombre, categoría, subcategorías, talla, género, temporada, precio, ubicación, condición y la misma lista de piezas (se duplica el árbol por unidad).
- Cada unidad arranca como "disponible" y a partir de ahí tiene **vida propia** (se alquila, se lava, se da de baja, etc.) — esto es justo lo que el negocio necesita para trazabilidad real.

Esto **no** requiere cambios en alquileres / lavandería / taller / movimientos / dashboard: ya operan por unidad. Lo que sí mejora la "data agregada" es que los reportes podrán agrupar por nombre+talla y ver "tengo 5 Elsa M: 3 disponibles, 1 alquilada, 1 en lavandería".

## Dónde colocar el campo

**Ubicación: Paso 1 "Identificación" del wizard `DisfrazForm.tsx`**, debajo de "Nombre" y antes de la fila Disfraz/Categoría/Subcategorías.

- Visible solo en **modo Alta** (al editar una unidad existente no tiene sentido; queda oculto).
- Etiqueta: **"Cantidad de unidades a registrar"** con ayuda visual: *"Se generará un SKU y QR independiente por cada unidad. Cada una podrá alquilarse, lavarse y dar de baja por separado."*
- Input numérico con `+ / -` (min 1, max 50, default 1).
- Si cantidad > 1, el Paso "Ubicación" muestra una nota: *"Las N unidades se asignarán inicialmente a esta misma ubicación."*
- Si cantidad > 1, el Paso "Piezas" muestra: *"Esta lista de piezas se duplicará para cada unidad."*
- Si cantidad > 1, al final NO se abre el diálogo de impresión QR individual; en su lugar se muestra un resumen *"Se registraron N unidades: DJ-000123 a DJ-000127"* con botón **"Imprimir QRs de las N unidades"**.

## Cambios técnicos (resumen para revisión luego del approval)

```text
src/components/inventory/DisfrazForm.tsx
  - FormData: + cantidad: number (default 1)
  - UI: input cantidad en Paso 1, oculto en edición
  - handleSubmit (rama !isEditing):
      • pre-check duplicados: si cantidad > 1, omitirlo (es esperado tener varias unidades con mismo nombre/talla)
      • loop i=0..cantidad-1: crear disfraz + sus piezas
      • setCreatedDisfraz: nuevo modo "lote" con lista de SKUs
src/components/inventory/QRLabelPrint.tsx
  - aceptar array de disfraces (lote) además del modo single
supabase (índice único)
  - revisar idx_disfraces_unique_active: hoy bloquea Nombre+Categoría+Talla.
    Si el negocio acepta tener N unidades idénticas, ESTE ÍNDICE DEBE ELIMINARSE
    o cambiarse para no incluir el trío activo. Decisión de negocio — preguntar al usuario antes de tocar.
```

## Pregunta para confirmar antes de implementar

El índice único actual (`idx_disfraces_unique_active`) hoy **impide** registrar dos disfraces activos con el mismo Nombre+Categoría+Talla. Para que "cantidad > 1" funcione, ese índice debe eliminarse.

**¿Confirmás que querés permitir múltiples unidades físicas con el mismo Nombre+Categoría+Talla (cada una con su SKU/QR único)?** Si sí, lo elimino como parte de esta migración.