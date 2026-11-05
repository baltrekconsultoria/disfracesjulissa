# Ordenar el historial de Recepción por fecha

## Mejor práctica recomendada
Encabezados de columna que se pueden tocar para ordenar (como en Finder o Numbers de Apple):
- **Fecha de salida** y **Devolución esperada** se vuelven botones en el encabezado.
- Un toque ordena de la más próxima a la más lejana (flecha ↑); otro toque invierte (flecha ↓).
- La columna activa se resalta y muestra su flecha; las demás muestran un ícono tenue de "ordenable".
- Por defecto: **Devolución esperada, más próxima primero** (lo que hoy ya pasa, pero ahora visible).
- Al cambiar de orden, la lista vuelve a la página 1.
- Para estados ya recibidos, el encabezado **Fecha de devolución** también se puede invertir (más reciente / más antigua).

Por qué es la mejor opción: no agrega controles nuevos, el usuario ordena justo sobre la columna que está mirando y siempre ve cómo está ordenada la lista.

## Qué no cambia
Filtros Vestuario/Muñeco y estado, paginación, datos, Kommo y publicación.

## Detalles técnicos
- `src/pages/Recepcion.tsx`: estado `orden = { campo: "fecha_devuelve" | "fecha_recoge" | "fecha_devolucion_real", asc: boolean }`; reinicia al cambiar de estado (pendiente vs recibido).
- `orderBy` de `useAlquileres` se arma con el campo elegido primero, luego el otro como desempate y `numero_contrato`; `nullsFirst: false`.
- Encabezado como `<button>` con `ArrowUp`/`ArrowDown`/`ArrowUpDown` (lucide) y `aria-sort` para accesibilidad.
- Verificar con Playwright que el orden cambia al tocar cada encabezado.
