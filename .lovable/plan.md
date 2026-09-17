# Corregir la fecha de devolución en Recepción

## Qué pasa hoy

La fecha que se acuerda con el cliente al crear el contrato (en 000456: recoge el 18/09, devuelve el 21/09) se guarda en el campo "devuelve" del contrato. Recepción, en cambio, lee otro campo antiguo de "devolución esperada" que en todos los contratos actuales está vacío (verificado: los últimos 10 contratos lo tienen vacío). Al no encontrar nada, la pantalla muestra solo "Salida: 17/09" — que es el día en que se registró la salida, no el día de devolución. De ahí el 17 en lugar del 21.

## Qué se va a hacer

1. En Recepción, la columna **Devolución esperada** mostrará la fecha pactada de devolución del contrato (la misma que ves en el detalle: "Devuelve"). Si un contrato antiguo tuviera la fecha en el campo viejo, se usará esa como respaldo.
2. Debajo seguirá apareciendo la fecha de recojo/salida como referencia.
3. El **orden** de la lista pasará a calcularse con la misma fecha pactada: de la más próxima a vencer a la más lejana, con la salida como desempate.
4. Se aplicará la misma corrección en los otros puntos de Recepción donde hoy se muestra "Dev. esperada": la ficha del disfraz escaneado, las listas de resultados de búsqueda y el panel de inspección, para que en toda la pantalla figure la misma fecha.
5. Si un contrato realmente no tiene fecha pactada, se mostrará un guion en vez de una fecha engañosa.

No se tocan contratos, datos ni ningún otro módulo; solo cómo Recepción lee y ordena esa fecha.

## Detalle técnico

- `src/pages/Recepcion.tsx`: usar `fecha_devuelve ?? fecha_devolucion_esperada` en la celda de la columna y en las líneas "Dev. esperada" (líneas ~363, ~458, ~498, ~594, ~749).
- Ordenamiento pendiente de recepción: `orderBy` pasa a `[{ fecha_devuelve asc, nullsFirst false }, { fecha_devolucion_esperada asc, nullsFirst false }, { fecha_salida asc }]`.
- Verificar que `useAlquileres` incluya `fecha_devuelve` en el `select`; añadirlo si falta.
- Sin cambios de base de datos ni migraciones.

## Verificación

- Typecheck y build.
- Comprobar en Recepción (filtro Alquilado) que 000456 muestre 21/09 y que la lista quede ordenada por esa fecha.
