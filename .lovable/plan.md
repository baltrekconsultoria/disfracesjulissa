# Filtro de fechas en Alquileres

## Qué verás
Junto al buscador y al selector de estado, un botón con calendario que dice **"Todo el tiempo"**. Al abrirlo:

- Un selector segmentado estilo Apple: **Creados** | **Cerrados**.
  - Creados: contratos registrados en el rango (fecha de creación).
  - Cerrados: contratos devueltos en el rango (fecha de devolución real).
- Atajos rápidos: Hoy, Ayer, Últimos 7 días, Este mes, Mes pasado, Todo el tiempo.
- Calendario en español (Lu–Do, mes y flechas), para elegir un día o un rango (primer clic inicio, segundo clic fin), con hoy resaltado.
- Botón **Listo** para aplicar y **Limpiar** para volver a "Todo el tiempo".
- El botón muestra el rango elegido, p. ej. "Creados · 01/10/2026 – 24/10/2026", con una X para quitarlo.

El filtro se combina con la búsqueda y el estado; la paginación ("Página X de Y") y el total se recalculan y se vuelve a la página 1 al cambiarlo.

## Principios Apple aplicados
Claridad (una sola etiqueta legible), deferencia (popover ligero, sin pantallas nuevas), consistencia (mismos colores terracota/crema), accesible por teclado, áreas táctiles amplias y estado vacío claro: "No hay alquileres en este rango".

## Detalle técnico
- `src/hooks/useAlquileres.ts`: nuevos parámetros opcionales `fechaTipo: "creados" | "cerrados"`, `fechaDesde`, `fechaHasta` (YYYY-MM-DD). Se aplican en servidor con `gte/lt` sobre `created_at` o `fecha_devolucion_real`, convirtiendo los límites a 00:00 America/Lima (fin exclusivo = día siguiente) con `sumarDiasCalendario`. Sin parámetros, el comportamiento actual no cambia (Recepción no se afecta).
- Nuevo `src/components/alquileres/FiltroFechasAlquiler.tsx` con Popover + ToggleGroup + Calendar shadcn (`mode="range"`, locale `es`, `weekStartsOn: 1`, `pointer-events-auto`).
- `src/pages/Alquileres.tsx`: estado del filtro, incluirlo en la consulta y `setPage(0)` al cambiar.
- Función pura `rangoFechasLima(desde, hasta)` en `src/lib/fechas.ts` con pruebas (límites de día en Lima, fin de mes).
- Sin cambios de base de datos, funciones ni Kommo.
