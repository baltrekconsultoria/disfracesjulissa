## Objetivo
Permitir que la búsqueda en los módulos de Alquileres y Recepción filtre/encuentre registros también por el número de DNI del cliente, no solo por contrato, SKU o nombre.

## Cambios necesarios

### 1. Módulo Alquileres (`src/pages/Alquileres.tsx`)
- **Filtro de tabla** (client-side): En la función de filtrado `rows` (líneas 38-46), agregar `a.clientes?.dni?.toLowerCase().includes(s)` como condición adicional.
- **Placeholder del input**: Cambiar de "N° contrato, SKU, cliente…" a "N° contrato, SKU, cliente, DNI…".

### 2. Módulo Recepción (`src/pages/Recepcion.tsx`)
- **Hook `useAlquilerActivoPorSKU`** (líneas 47-96): Renombrar a `useAlquilerActivoPorBusqueda` o similar. Modificar para que, además de buscar disfraces por SKU, también busque clientes por DNI y combine ambos resultados:
  1. Buscar disfraces cuyo SKU coincida (como ahora).
  2. Buscar clientes cuyo DNI coincida con el texto ingresado.
  3. Obtener alquileres activos/reservados para los disfraces encontrados **y** para los clientes encontrados.
  4. Unir ambos conjuntos de resultados sin duplicados.
  5. Para los inactivos (sin alquiler activo): aplicar la misma lógica de unión.
- **Placeholder del input**: Cambiar de "Escanee QR o ingrese SKU..." a "Escanee QR, SKU o DNI del cliente...".
- **Mensaje sin resultados**: Actualizar el mensaje "No se encontró ningún disfraz con ese SKU" para reflejar la búsqueda más amplia.

## Criterios de éxito
- En Alquileres: escribir un DNI en el campo de búsqueda filtra correctamente los contratos del cliente con ese DNI.
- En Recepción: escribir un DNI en el campo de búsqueda muestra los alquileres activos del cliente con ese DNI en la lista desplegable.
- No se rompen las búsquedas existentes por SKU, nombre de cliente o número de contrato.