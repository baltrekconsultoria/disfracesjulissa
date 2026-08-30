# Ver todos los disfraces de un mismo contrato en el detalle

## Qué está pasando

El contrato 000400 sí tiene **2 disfraces** registrados (DJ-000215 BURRO DE SHREK y DJ-000458 SHREK FIBRA). Verificado en la base: hay 2 filas de alquiler compartiendo el número de contrato 000400 (lo mismo ocurre en 000402 con 3, 000403 y 000408 con 2).

El problema es solo de presentación: la ventana "Detalle del contrato" carga **una sola fila** (la que se hizo clic) y por eso muestra un único disfraz. La lista, en cambio, muestra una fila por disfraz, y por eso "sale separado".

## Qué se va a cambiar (solo visual)

1. **Detalle del contrato**: la sección DISFRAZ pasa a ser "DISFRACES (N)" y lista todos los ítems del contrato, cada uno con SKU, nombre, talla, su estado individual y su indicador de traslado si aplica.
2. **Fechas y montos**: se mantienen los datos del contrato, y se muestra el total del contrato como suma de los ítems (Total, A cuenta y Resta consolidados), indicando el desglose por disfraz.
3. **Lista de alquileres**: cuando un número de contrato tiene más de un disfraz, cada fila muestra un distintivo del tipo "1 de 2" junto al número de contrato, para que quede claro que pertenecen al mismo contrato y no son contratos duplicados.

No se cambia nada del flujo de firmas, PDF, Kommo, ni la lógica de negocio: solo lo que se ve en pantalla.

## Detalle técnico

- `src/hooks/useAlquileres.ts`: en `useAlquiler`, tras cargar la fila por `id`, hacer una consulta adicional a `alquileres` filtrando por `numero_contrato` (con embed de `disfraces`) y devolverla como `items` en el objeto retornado. Se conserva la fila principal tal cual para no alterar consumidores existentes.
- `src/components/alquileres/AlquilerDetailDialog.tsx`: renderizar `items` en la sección de disfraces (fallback al disfraz único si `items` viene vacío) y calcular los totales consolidados a partir de `items`.
- `src/pages/Alquileres.tsx`: calcular en cliente, sobre la página ya cargada, el conteo por `numero_contrato` y mostrar el distintivo "x de N".
- Validación: `vitest` + typecheck, y revisión visual del contrato 000400 en el navegador.
