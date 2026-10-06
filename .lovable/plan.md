# Disfraces a pedido desde Alta de Disfraz

Regla base: **solo el disfraz tiene código y QR**. Las prendas (capas, gorros...) y las piezas no tienen código; se manejan como **cantidades** (ej. 10 capas, 5 gorros). Se reutiliza el Alta de Disfraz con sus 4 pasos; no se crea otro módulo.

## Revisión del Alta actual

| Paso | Hoy | Ajuste |
|---|---|---|
| 1. Identificación | Nombre, cantidad, tipo Vestuario/Muñeco, categoría, subcategorías, género, talla, temporada, precio | Agregar el interruptor **"Disfraz a pedido"**. Categorías, tallas y temporadas actuales sirven; los valores que falten se agregan desde Taxonomías como hoy |
| 2. Ubicación | Almacén y ubicación | Sin cambios |
| 3. Piezas | Piezas fijas escritas a mano | Además se pueden **tomar prendas del stock** o marcarlas como **confeccionadas** |
| 4. Condición | Estado y resumen | El resumen muestra el origen de cada pieza y qué se descuenta del stock |

## Flujo para el usuario

```text
Alta de Disfraz
 1. Nombre: MAGO OSCURO   [x] Disfraz a pedido   Cliente/contrato (opcional)
 2. Ubicación
 3. Piezas:  + Del stock: CAPA NEGRA L (quedan 10)  -> 1
             + Del stock: GORRO MAGO (quedan 5)     -> 1
             + Confeccionar: TÚNICA BORDADA
 4. Condición -> Guardar = 1 código nuevo (DJ-xxxxxx), stock: capas 9, gorros 4
```
Después el disfraz se alquila normalmente desde Alquileres, con su código.

## Qué se va a hacer

### 1. Stock de prendas sin código
- Nueva pantalla **Inventario → Stock de prendas**: nombre (CAPA NEGRA), tipo, talla, cantidad disponible y cantidad en uso.
- Botones **+ Ingresar** (compra o confección) y **− Retirar** (merma o daño), siempre con motivo e historial.
- Los tipos de prenda salen de la lista de piezas que ya existe (72 valores), así no hay que escribir de nuevo.

### 2. Alta de Disfraz: "Disfraz a pedido"
- Paso 1: el interruptor muestra un aviso ("Se armará con prendas del stock y/o confeccionadas") y fija la cantidad en 1.
- Paso 3: cada pieza puede ser:
  - **Pieza normal** (como hoy).
  - **Del stock:** buscador con lo disponible. Si no alcanza la cantidad, se bloquea con el mensaje "Solo quedan N".
  - **Confeccionada:** pieza nueva hecha para este disfraz, con costo opcional.
- Al guardar se crea el disfraz con un solo código y se descuentan las prendas del stock en el mismo paso.
- Etiqueta "A pedido" en Inventario y en el contrato.

### 3. Qué pasa al terminar el alquiler
En el detalle del disfraz a pedido, o en Recepción después de Lavandería, se elige:
- **Desarmar:** las piezas tomadas del stock vuelven a su cantidad. Las confeccionadas se pueden sumar al stock como prenda nueva o darse de baja. El disfraz queda de baja con motivo "Desarmado" y su historial se conserva.
- **Conservar como disfraz fijo:** queda como un disfraz más del catálogo y sus prendas siguen descontadas.
- Si no se elige nada, el disfraz se queda armado. Desarmarlo después sigue disponible desde su detalle.

### 4. Reglas y permisos
- Un disfraz con alquiler en curso no se puede desarmar.
- Si una pieza vuelve dañada o perdida, no regresa al stock y se registra como merma.
- Ingresos y retiros de stock requieren permiso de Inventario. Todo queda en auditoría.

## Detalle técnico
- Migración aditiva:
  - `prendas_stock` (nombre, tipo, talla, cantidad_disponible, cantidad_en_uso, activo) y `prendas_stock_movimientos` (prenda_id, delta, motivo, disfraz_id, user_id), con GRANTs, RLS por `has_permission('inventario',…)` y auditoría.
  - `disfraces`: `es_a_pedido boolean default false`, `armado_contrato text null`.
  - `piezas`: `origen text default 'normal'` (normal|stock|confeccion), `prenda_stock_id uuid null`, `costo_confeccion numeric null`.
  - RPCs SECURITY DEFINER con chequeo de permiso: `crear_disfraz_a_pedido_descontar(_disfraz_id, _items)` (bloquea si falta stock, `FOR UPDATE`) y `desarmar_disfraz(_disfraz_id, _confeccionadas_a_stock bool)` (rechaza si hay alquiler en curso).
- Frontend: `DisfrazForm.tsx` (interruptor, `PiezasBuilder` con origen stock/confección y buscador), nueva página `StockPrendas.tsx` + hook `usePrendasStock`, acción "Desarmar / Conservar" en el detalle del disfraz y en Recepción, filtro y etiqueta "A pedido" en Inventario.
- Tests: descuento correcto, bloqueo por falta de stock, desarmar devuelve cantidades, no desarmar con alquiler en curso, piezas dañadas no regresan.
