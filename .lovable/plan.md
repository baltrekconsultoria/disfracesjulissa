# Disfraces a pedido usando el mismo Alta de Disfraz

Reglas:
- Se usa el **mismo Alta de Disfraz**, con los mismos 4 pasos y los mismos campos.
- No hay campo de cliente.
- Solo se **agregan opciones** dentro de los campos que ya existen.
- **Solo el disfraz tiene código y QR.** Las piezas (capa, gorro...) no tienen código.

## Revisión campo por campo

| Paso / campo | Hoy | Ajuste (solo opciones nuevas) |
|---|---|---|
| 1. Nombre | Texto libre | Sin cambio (ej. MAGO OSCURO) |
| 1. Cantidad | N unidades con código propio | Sin cambio (normalmente 1) |
| 1. **Disfraz** | Vestuario, Muñeco | Agregar la opción **"Otros disfraces (a pedido)"** |
| 1. Categoría | 16 categorías de vestuario | Con "Otros disfraces" se usa la misma lista. Agregar **FANTASÍA** (magos, brujas, hechiceros) |
| 1. Subcategorías | 57 valores | Agregar **MAGOS Y BRUJAS** y **PERSONAJE INVENTADO** |
| 1. Género / Talla / Temporada / Precio | Listas actuales | Sin cambio: sirven tal cual |
| 2. Ubicación | Almacén y ubicación | Sin cambio |
| 3. **Piezas** | Lista de 72 piezas (ya tiene CAPA, GORRO, SOMBRERO, TÚNICA, MÁSCARA, PELUCA...) | Agregar a la lista: **VARITA, CORONA, ALAS, CETRO, ESCOBA, BÁCULO** |
| 4. Condición | Estado y resumen | Sin cambio. El resumen muestra "Otros disfraces (a pedido)" |

Así el usuario arma "MAGO OSCURO" igual que cualquier alta. Elige "Otros disfraces (a pedido)" y en Piezas marca CAPA y GORRO. El sistema genera **un solo código y QR**, y luego se alquila, lava y repara con el flujo de siempre.

## Cuando el cliente devuelve el disfraz armado
- **Se queda armado:** no hay que hacer nada, sigue como un disfraz más del inventario.
- **Se desarma:** se usa el botón **"Dar de baja"** que ya existe, con el motivo nuevo preseleccionable **"DESARMADO: piezas regresan al almacén"**. El historial del disfraz y de sus alquileres se conserva.
- En Inventario se puede filtrar por **"Otros disfraces (a pedido)"** con el mismo filtro de "Disfraz".

## Fuera de este alcance
Contar el stock de capas y gorros sueltos (ej. "quedan 9 capas") necesitaría una pantalla nueva. Por ahora no se incluye, para respetar la regla de no agregar campos. Se puede ver más adelante si lo necesitan.

## Detalle técnico
- Sin migración de estructura: el valor `otros` ya existe en el tipo de categoría de disfraz. Agregarlo a `CATEGORIAS` en `useDisfraces.ts` con la etiqueta "Otros disfraces (a pedido)".
- `DisfrazForm.tsx`: tratar `otros` igual que `vestuario` (mismas listas de categoría/subcategoría/talla, mismo constructor de piezas); hoy la lógica usa `isVest = categoria === "vestuario"`.
- Datos nuevos (inserción en Taxonomías): `categoria_vestuario` FANTASÍA; `subcategoria_vestuario` MAGOS Y BRUJAS, PERSONAJE INVENTADO; `pieza` VARITA, CORONA, ALAS, CETRO, ESCOBA, BÁCULO; `tipo_disfraz` OTROS.
- `BajaDialog.tsx`: botón rápido de motivo "DESARMADO: PIEZAS REGRESAN AL ALMACÉN".
- Revisar que filtros, etiquetas y PDF de contrato muestren "Otros disfraces" en vez de un valor vacío.
- Tests: alta con "Otros disfraces" usa las listas de vestuario y guarda piezas; el filtro de Inventario lo encuentra.
