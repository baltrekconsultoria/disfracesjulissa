# Plan: tickets de mesa de ayuda (fotos y ubicaciones)

## Ticket 1 — La sincronización no encuentra fotos de "Unicornio" ni de los muñecos nuevos

**Causa confirmada:** la sincronización lee el inventario y la lista de fotos con el tope por defecto de 1.000 filas. Hoy hay 1.472 disfraces activos y 1.016 fotos, así que los disfraces más recientes (como UNICORNIO, DJ-001524, y los muñecos recién dados de alta) no se comparan y aparecen como "No encontradas". Además, algunos disfraces que ya tienen foto pueden tomarse como "sin foto".

**Solución:**
- Leer el inventario completo y todas las fotos por lotes, sin tope.
- Volver a desplegar solo la función de sincronización de fotos.
- Prueba: "Unicornio" y un muñeco nuevo pasan a "Importadas" o "Por confirmar"; volver a ejecutar no duplica fotos.
- La opción "Volver a buscar no encontradas" vuelve a funcionar con los 75 pendientes.

## Ticket 2 — "Breña piso 4" no aparece al asignar ubicación

**Causa confirmada:** el buscador solo muestra ubicaciones de tipo **Sector**. En Piso 4 existen 5 bloques y 29 secciones activas, pero **ningún sector**, así que no queda nada que mostrar. La base de datos sí permite guardar cualquier ubicación de último nivel (sin subniveles).

**Solución (aplica también a ubicaciones futuras):**
- El buscador mostrará toda ubicación activa de último nivel (sección sin sectores, sector, etc.), igual que la regla de la base de datos.
- Aplicarlo a todos los selectores de ubicación: alta/edición de disfraz, selector en árbol, filtros de inventario y recepción/traslados.
- Revisión de solo lectura de todas las ubicaciones: listar las de último nivel que hoy no se pueden elegir, y las que tienen nombres duplicados ("Seccion 1" inactiva junto a "Sección 1").
- Prueba: escribir "breña piso 4" muestra las secciones de Piso 4 y se puede guardar un disfraz ahí.

## Fuera de alcance
- No crear ni renombrar ubicaciones, ni modificar fotos existentes, sin tu autorización.
- No publicar hasta que lo apruebes.

## Detalles técnicos
- `drive-sync-fotos/index.ts` `loadDisfracesIndex`: paginar `disfraces` y `disfraz_fotos` con `.range()` (patrón de `useUbicaciones`).
- `UbicacionQuickSelect.tsx` (y `UbicacionTreeSelect`, demás usos de `tipo === "sector"`): sustituir por `esHoja` = activo y sin hijos activos, en un helper compartido de `useUbicaciones`.
- Prueba unitaria del helper de hoja y del paginado.
