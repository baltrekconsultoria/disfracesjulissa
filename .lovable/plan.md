# Corregir el total duplicado en contratos con varios disfraces

## Qué está pasando

Verificado en la base: en el contrato 000400 las dos filas de alquiler tienen `total = 180.00` **cada una**, pero ese 180 no es el precio de cada disfraz: es el **total del contrato completo**, que el sistema guarda repetido en todas las filas del mismo contrato (se copia igual en `total`, `a cuenta`, `garantía`, `medio de pago`).

El cambio reciente en "Detalle del contrato" sumó esos montos por fila, y por eso muestra 360 (180 + 180) en vez de 180. El PDF del contrato no está afectado: toma el monto de una sola fila.

Casos similares confirmados (todos los contratos con más de un disfraz muestran el total inflado en el detalle): 000408, 000403, 000402, 000400, 000269, 000249, 000248, 000247, 000246, 000244.

## Qué se va a cambiar (solo pantalla)

1. **Fechas y montos**: volver a mostrar Total / A cuenta / Resta del contrato tal como están guardados (sin sumar filas), y quitar la leyenda "Montos consolidados de los N disfraces".
2. **Lista de disfraces**: dejar de mostrar el monto del contrato al costado de cada disfraz. En su lugar, mostrar el precio de alquiler del propio disfraz cuando exista en la ficha; si no existe, no mostrar monto. Así nunca se confunde el total del contrato con el precio de una prenda.
3. No se toca cómo se guardan los datos, ni el PDF, ni firmas, ni Kommo.

## Detalle técnico

- `src/components/alquileres/AlquilerDetailDialog.tsx`: eliminar `totalContrato` / `aCuentaContrato` (los `reduce` sobre `items`) y usar `alquiler.total` y `alquiler.a_cuenta`; en la fila de cada ítem reemplazar `money(it.total)` por `money(it.disfraces?.precio_alquiler)` renderizado solo si no es nulo.
- `src/hooks/useAlquileres.ts`: en la consulta de `items` de `useAlquiler`, añadir `precio_alquiler` al embed de `disfraces`.
- Validación: typecheck + `vitest`, y revisión visual del contrato 000400 (debe decir Total S/ 180.00, Resta S/ 180.00).
