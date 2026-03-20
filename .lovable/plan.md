

## Plan: Corregir error de duplicado — mantener restricción, arreglar pre-validación

### Problema
El usuario quiere mantener la restricción de unicidad (no permitir dos disfraces idénticos activos con mismo nombre + categoría + talla), pero al registrar disfraces **diferentes** aparece el error de duplicado.

### Causa raíz
La pre-validación en el formulario (líneas 152-170) usa `.ilike("nombre", form.nombre.trim())` **sin normalizar a mayúsculas**, mientras que el índice de la base de datos usa `UPPER(nombre)`. Además, hay un posible problema con la comparación de `talla`: cuando la talla está vacía (`""`), el formulario envía `talla: null` al payload pero la pre-validación busca `.is("talla", null)`, lo cual puede no coincidir si en la DB el valor es `""` en vez de `NULL`.

El índice usa `COALESCE(talla, '')`, lo que significa que `NULL` y `''` son tratados como iguales en la DB, pero la pre-validación no refleja esa lógica.

### Solución

**1. Corregir pre-validación en `DisfrazForm.tsx` (líneas 152-170)**
- Normalizar el nombre con `.trim()` (ya lo hace) — OK
- Corregir la lógica de talla: buscar tanto `NULL` como `''` usando `.or('talla.is.null,talla.eq.')` cuando la talla está vacía
- Excluir el disfraz actual cuando se está editando (agregar `.neq("id", disfraz.id)`)

**2. Mejorar el mensaje de error en `useCreateDisfraz` (`useDisfraces.ts`)**
- Mantener el caso 23505 con mensaje descriptivo como respaldo

### Archivos a modificar
- `src/components/inventory/DisfrazForm.tsx` — corregir lógica de pre-check de talla y agregar exclusión en edición

