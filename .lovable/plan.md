# Mantener el filtro de búsqueda en Inventario

## Problema

En Inventario, el buscador se comporta como si todo lo escrito fuera un escaneo:

1. Al escribir un texto (ej. `GANGSTER SEXY`) y pulsar Enter, el sistema lo trata como código: busca un SKU exacto, no lo encuentra y muestra "Código no reconocido".
2. Después de cualquier escaneo o búsqueda, y también al cerrar la ficha de detalle, el campo se vacía automáticamente (`clearAndRefocus`), por lo que la lista filtrada se pierde y hay que volver a escribir o escanear.

## Qué se va a cambiar

1. **Enter con texto = filtrar, no escanear.**
   - Si lo escrito es un QR/UUID/URL válido o un SKU con formato `DJ-000000`, sigue funcionando el escaneo → abre la ficha del disfraz.
   - Si es texto libre (nombre, palabras, fragmento), Enter aplica el filtro de inmediato (sin esperar el debounce) y la tabla muestra todas las coincidencias, con sus fotos.

2. **El filtro se mantiene.**
   - Ya no se limpia el buscador al cerrar la ficha de detalle: al volver, la lista sigue filtrada y en la misma página.
   - Tras un escaneo por QR, el texto tampoco se borra por sí solo (queda listo para el siguiente escaneo seleccionándose completo, de modo que escanear encima lo reemplaza sin duplicar caracteres).

3. **Limpieza explícita.**
   - Botón "X" dentro del buscador para limpiar cuando el usuario lo decida.
   - El botón existente de "Limpiar filtros" sigue borrando todo, incluido el texto.

4. **Estabilidad visual.** La lista mantiene resultados previos mientras se recarga (sin parpadeo ni salto a "vacío"), y el scroll/paginación no se reinicia al abrir y cerrar una ficha.

## Detalle técnico

Archivo: `src/components/inventory/InventoryList.tsx`

- `handleScanKeyDown`: aplicar `processScanRaw` solo si `extractDisfrazIdFromScan(raw)` devuelve un id o si el valor coincide con el patrón de SKU (`/^DJ-\d+$/i`). En caso contrario, cancelar el debounce y hacer `setSearchText(raw)` + `setPage(0)`.
- Sustituir `clearAndRefocus()` por un `refocusSearch()` que solo re-enfoca y hace `select()` del texto, sin vaciar el input ni `setSearchText("")`.
  - Usarlo en `handleDetailClose` y al final de `processScanRaw`.
  - Mantener el borrado real solo en el handler de "Limpiar filtros" y en el nuevo botón X.
- Añadir botón X (icono `X` de lucide) dentro del input cuando haya valor; limpia el DOM value, `setSearchText("")`, `setPage(0)` y re-enfoca.
- Verificar que la query de disfraces conserve `placeholderData: keepPreviousData` para evitar el parpadeo.

Sin cambios de base de datos ni de otros módulos.
