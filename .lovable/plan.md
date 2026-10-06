# Disfraces a pedido ("Otros disfraces") armados con prendas sueltas

## Revisión del Alta de Disfraz (4 pasos)

| Paso | Hoy | ¿Sirve para prendas sueltas? |
|---|---|---|
| 1. Identificación | Tipo Vestuario/Muñeco, 16 categorías, subcategorías, 15 tallas (XS–XXL, 1–16), 7 temporadas, cantidad N con SKU/QR propio | Casi. Falta un tipo **"Prenda suelta"** y su lista de categorías (CAPA, GORRO, SOMBRERO, MÁSCARA, PELUCA, VARITA, etc.) |
| 2. Ubicación | Ubicación en almacén | Sí, sin cambios |
| 3. Piezas | Piezas fijas del disfraz, sin código propio | No aplica: una prenda suelta es una sola pieza. Se completa sola |
| 4. Condición | Estado y resumen | Sí, sin cambios |

Conclusión: cada capa y cada gorro se da de alta como **prenda suelta con su propio código y QR** (10 capas = 10 códigos). Así cada una se alquila, se lava, se repara y vuelve al stock por separado, como ya funciona hoy.

## Qué se va a hacer

### 1. Alta de Disfraz: tipo "Prenda suelta"
- Nuevo valor en "Disfraz": **Prenda suelta**, junto a Vestuario y Muñeco.
- Al elegirlo aparece "Tipo de prenda" con lista editable (CAPA, GORRO, SOMBRERO, MÁSCARA, PELUCA, CORONA, VARITA, ALAS, CAPUCHA, GUANTES, BOTAS, CINTURÓN). Se pueden agregar valores nuevos desde Taxonomías.
- Talla, temporada, género y precio de alquiler se usan igual que hoy.
- El paso 3 se salta solo (una pieza con el mismo nombre).
- Filtro "Prendas sueltas" en Inventario.

### 2. Alquileres: botón "Disfraz a pedido"
- En el paso de disfraces, un botón **"Armar disfraz a pedido"**:
  1. Nombre del armado (ej. MAGO OSCURO).
  2. Buscar o escanear prendas disponibles (capa, gorro...); muestra cuántas hay libres por tipo y talla.
  3. Precio total del armado (sugerido como la suma de las prendas, editable).
- En el contrato y el PDF se ve como **"MAGO OSCURO (a pedido)"** con sus prendas y códigos debajo.
- Las reglas de disponibilidad, reservas y fechas son las mismas: una capa alquilada no se puede usar en otro armado en esas fechas.

### 3. Devolución
- En Recepción cada prenda se recibe por su código y pasa por Lavandería → Inventario por separado.
- El armado no queda guardado como disfraz: sigue existiendo solo en el historial del contrato.
- Si falta una prenda, el contrato lo muestra pendiente.

## Detalle técnico
- Datos: taxonomía `tipo_disfraz` += `PRENDA`; nuevo tipo `categoria_prenda` con los valores iniciales (se insertan como datos). Las prendas usan `categoria='accesorios'` (ya existe en el enum) + `categoria_vestuario` = tipo de prenda.
- Migración aditiva en `alquileres`: `armado_grupo uuid NULL`, `armado_nombre text NULL`, con índice en `armado_grupo`. Sin cambios en tablas existentes.
- `DisfrazForm.tsx`: rama `isPrenda` (lista de prenda, piezas auto `[{nombre}]`, saltar paso 3).
- Nuevo `ArmadoPedidoDialog.tsx` en el wizard de alquiler: genera N filas del mismo contrato (flujo multi-disfraz actual) con el mismo `armado_grupo`/`armado_nombre` y reparte el precio. `useCreateAlquilerGrupo` acepta estos campos.
- `ContractPDF` y `AlquilerDetailDialog`: agrupar filas por `armado_grupo`.
- Tests: alta de prenda sin paso 3, armado crea N filas agrupadas, PDF agrupa, una prenda ocupada queda bloqueada.
