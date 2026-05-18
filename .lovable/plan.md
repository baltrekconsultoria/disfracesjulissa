## Problema

Hoy cada unidad física es una fila independiente en la base de datos (con su propio SKU y QR único). Al registrar N unidades del mismo disfraz, en el inventario se ven como N filas separadas (ej. DJ-000602, DJ-000603, DJ-000604 "PRUEBAS PRUEBAS 01 / Vestuario / Talla 12") y al abrir el "ojito" de cualquiera no hay forma visual de saber que existen hermanas idénticas ni en qué estado está cada una.

Más allá del código (SKU), el usuario necesita identificar de un vistazo:
- Cuántas unidades idénticas existen
- Cómo están distribuidas por estado (disponibles, alquiladas, en lavandería, etc.)
- Acceso rápido a cada unidad hermana

## Solución propuesta: bloque "Unidades hermanas" en el detalle

Se define como **unidad hermana** todo disfraz activo que comparta exactamente: `nombre` + `categoria` + (`categoria_vestuario` si aplica) + `talla` + `genero`. Es el mismo criterio que ya usa el aviso de duplicados al dar de alta, por lo que es coherente con el resto del aplicativo.

### Cambios en `src/components/inventory/DisfrazDetail.tsx`

Agregar un nuevo bloque **"Unidades de este disfraz"** entre "Información General" y "Ubicación", solo visible cuando existe más de 1 unidad hermana.

Contenido del bloque:

1. **Encabezado con conteo total**: "5 unidades registradas de este disfraz" + badge sutil.

2. **Resumen por estado** (chips horizontales con el color semántico ya existente del sistema unificado de 11 estados):
   ```
   [● 3 Disponibles]  [● 1 Alquilado]  [● 1 En lavandería]
   ```

3. **Listado compacto de las hermanas** (tabla mini o lista):
   - SKU (la actual marcada con un punto/indicador "estás viendo esta")
   - Estado (badge)
   - Ubicación (breadcrumb corto)
   - Condición
   - Acción: ícono "ojo" para abrir el detalle de esa hermana sin cerrar el modal (reemplaza el `disfraz` actual del estado)

4. Si la lista supera 8 hermanas, mostrar las primeras y un "Ver todas (N)" que filtra el inventario por ese nombre+talla.

### Cambios en `src/hooks/useDisfraces.ts`

Agregar hook `useHermanas(disfraz)` que consulta:
```sql
select id, sku, estado_alquiler, condicion_general, ubicacion_id, activo
from disfraces
where activo = true
  and nombre = $nombre
  and categoria = $categoria
  and (categoria_vestuario is not distinct from $cat_vest)
  and (talla is not distinct from $talla)
  and (genero = $genero)
order by sku
```
Cacheado por React Query con `staleTime` corto para que refleje cambios de estado entre módulos.

### Cambios mínimos adicionales

- **`InventoryList.tsx`** (opcional, mejora secundaria): mostrar en la columna SKU un mini-badge "×N" cuando una fila tiene hermanas, para identificar agrupaciones desde la grilla sin necesidad de abrir el detalle. Es un agregado visual, no cambia la lógica de filas individuales.

### Lo que NO cambia

- Estructura de la BD: cada unidad sigue siendo una fila con SKU/QR únicos y ciclo de vida independiente.
- Flujos de alquiler, lavandería, taller, recepción: ya operan por unidad y siguen igual.
- No se introduce concepto de "modelo padre" ni agrupación a nivel de datos — la agrupación es derivada en tiempo de lectura.

## Resultado para el usuario

Al hacer click en el ojito de DJ-000602, además de toda la información actual, verá una sección clara que dice "5 unidades registradas" con el desglose por estado y la lista de las otras 4 hermanas (DJ-000603, DJ-000604, etc.) con su estado y ubicación, pudiendo saltar entre ellas con un click.
