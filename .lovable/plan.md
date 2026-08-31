# Búsqueda de Alquileres: arreglar "no existe"

## Qué está pasando

La búsqueda del módulo de Alquileres **no consulta la base de datos**: filtra únicamente las 25 filas de la página que ya está cargada en pantalla (`src/pages/Alquileres.tsx` línea 102, sobre el resultado paginado de `useAlquileres`).

Consecuencia: si el contrato buscado (p. ej. 000297) está en la página 4, 10 o 30, el buscador dice que no hay resultados aunque el registro sí exista. Por eso hay "casos similares": son todos los contratos que no están en la primera página.

Efectos secundarios del mismo diseño:
- El contador de resultados y la paginación siguen mostrando el total sin filtrar.
- Buscar `297` no encuentra `000297` (el número se guarda con ceros a la izquierda).
- Los contratos anulados nunca aparecen en la búsqueda salvo que se filtre explícitamente por ese estado.

## Qué se va a hacer

Convertir la búsqueda en una búsqueda **de servidor**, sobre toda la tabla:

1. Buscar por número de contrato, SKU y nombre del disfraz, y nombre/DNI del cliente (identidad sellada del contrato).
2. Normalizar el número de contrato: escribir `297` encuentra `000297`.
3. Que la paginación y el contador de resultados reflejen los resultados reales de la búsqueda.
4. Al escribir algo en el buscador, incluir también contratos anulados (marcados como tal) para que "no existe" solo se muestre cuando realmente no exista.
5. Mensaje de vacío más claro: "No se encontraron alquileres para «...»".

## Detalle técnico

- `useAlquileres` (`src/hooks/useAlquileres.ts`) pasa a aplicar `search` en la consulta:
  - Resolver primero los IDs coincidentes en `disfraces` (sku/nombre `ilike`) y en `contratos` (`cliente_nombre_snapshot`, `cliente_dni_snapshot` `ilike`) → listas de `disfraz_id` y `numero_contrato`.
  - Sobre `alquileres`, combinar con `.or(...)`: `numero_contrato.ilike.%term%`, `numero_contrato.eq.<term con padding a 6 dígitos>`, `disfraz_id.in.(...)`, `numero_contrato.in.(...)`.
  - Mantener el resto de filtros (estado, categoría, orden, rango) y el `count: "exact"` para la paginación.
- Eliminar el filtro cliente-side de `Alquileres.tsx` (líneas 102-111); `rows` pasa a ser directamente `data.data`.
- Debounce de ~300 ms en el input y reset de `page` a 0 al cambiar el término.
- Sin cambios de esquema, migraciones ni Edge Functions.
