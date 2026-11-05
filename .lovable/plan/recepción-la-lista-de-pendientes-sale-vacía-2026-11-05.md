# Recepción: la lista de pendientes sale vacía

## Causa confirmada
El módulo sí está actualizado. El problema es el filtro **Vestuario / Muñeco**: para filtrar, la pantalla primero junta los IDs de *todos* los disfraces de esa categoría (miles) y los mete en la dirección de la consulta. La dirección queda tan larga que el servidor la rechaza (registro del navegador: 22 respuestas «414 – URI demasiado larga»). Resultado: la tabla queda vacía en cualquier estado (Alquilado, Devuelto, etc.). Lo mismo afecta a la página Alquileres cuando se usa ese filtro.

## Arreglo
Filtrar la categoría directamente dentro de la misma consulta (unión con el disfraz), sin enviar la lista de IDs.

## Detalles técnicos
- `src/hooks/useAlquileres.ts` (`useAlquileres`): eliminar la pre-consulta de `disfrazIds` y `.in("disfraz_id", ids)`.
- Cuando hay `params.categoria`, usar `disfraces!inner(sku, nombre, categoria)` en el `select` y `.in("disfraces.categoria", vestuario ? ["vestuario","otros"] : [categoria])`. Conserva conteo exacto y paginación.
- Sin cambios de base de datos, Kommo ni publicación.
- Verificación: abrir Recepción con estado Alquilado en Vestuario y Muñeco, confirmar filas y respuesta 200; revisar Alquileres con el mismo filtro.
