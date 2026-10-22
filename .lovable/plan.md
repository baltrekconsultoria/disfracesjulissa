# Paginación visible en Alquileres

## Qué cambia
Hoy abajo de la tabla solo dice "Total: N" con botones Anterior / Siguiente, sin indicar en qué página estás.

Se agrega:
- Texto "Página X de Y" junto a los botones.
- Rango mostrado: "Mostrando 26–50 de 312 contratos".
- Botones numerados (1, 2, 3 … última) con la página actual resaltada en terracota, más Primera / Última.
- Al buscar un contrato, la búsqueda vuelve a la página 1 y el indicador muestra cuántas páginas tiene el resultado.

## Detalle técnico
- Solo `src/pages/Alquileres.tsx` (bloque de líneas ~500-505), usando `page`, `pageSize=25` y `data.count`.
- `totalPages = max(1, ceil(count/25))`; números con elipsis (primera, actual ±1, última).
- Confirmar que `setPage(0)` ocurre al cambiar búsqueda o estado.
- Sin cambios en base de datos ni servicios.
