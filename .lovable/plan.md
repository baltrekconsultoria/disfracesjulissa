# Disfraces a pedido: armar con prendas sueltas, confeccionar prendas nuevas y decidir si se desarma o queda fijo

## Revisión del Alta de Disfraz (4 pasos)

| Paso | Hoy | ¿Sirve para disfraces a pedido? |
|---|---|---|
| 1. Identificación | Tipo Vestuario/Muñeco, 16 categorías, subcategorías, 15 tallas, 7 temporadas, cantidad N con código/QR propio | Casi. Falta el tipo **"Prenda suelta"** y su lista (CAPA, GORRO, MÁSCARA...) |
| 2. Ubicación | Ubicación en almacén | Sí |
| 3. Piezas | Piezas fijas del disfraz, sin código propio | No para prendas sueltas: es una sola pieza y se completa sola |
| 4. Condición | Estado y resumen | Sí |

Conclusión: cada capa y cada gorro tiene **su propio código y QR**. Así se puede combinar, alquilar, lavar y volver al stock por separado.

## Qué se va a hacer

### 1. Alta de Disfraz: tipo "Prenda suelta"
- Nuevo valor en "Disfraz": **Prenda suelta**.
- "Tipo de prenda" con lista editable: CAPA, GORRO, SOMBRERO, MÁSCARA, PELUCA, CORONA, VARITA, ALAS, CAPUCHA, GUANTES, BOTAS, CINTURÓN. Se pueden agregar más desde Taxonomías.
- Talla, temporada, género y precio de alquiler como hoy. El paso 3 se salta solo.
- Filtro "Prendas sueltas" en Inventario.

### 2. Alquileres: botón "Armar disfraz a pedido"
1. Nombre del armado (ej. MAGO OSCURO).
2. Agregar prendas de dos formas:
   - **Del inventario:** buscar o escanear prendas disponibles; se ve cuántas hay libres por tipo y talla.
   - **Confeccionar nueva:** si no existe la prenda, se registra al momento (nombre, tipo, talla, costo de confección opcional). Se crea con su código y QR, queda marcada "Confeccionada para contrato N°…" y entra al inventario.
3. Precio total del armado (sugerido como suma de prendas, editable).
4. **Al devolver:** elegir "Desarmar" (opción por defecto) o "Conservar como disfraz fijo". Se puede cambiar hasta la recepción.
- Contrato y PDF muestran **"MAGO OSCURO (a pedido)"** con sus prendas y códigos debajo.
- Mismas reglas de disponibilidad y fechas: una prenda ocupada no se puede usar en otro armado.

### 3. Prendas confeccionadas pendientes
- Si la prenda todavía se está cosiendo, queda en estado **"En confección"** y el contrato muestra el aviso "Prendas por terminar".
- Taller ve esas prendas en su lista. Al marcarlas terminadas pasan a disponible y quedan reservadas para el contrato.
- La entrega (RECIBÍ) se bloquea mientras falte terminar una prenda.

### 4. Devolución en Recepción
- Cada prenda se recibe por su código y sigue Lavandería → Inventario.
- **Si se desarma:** cada prenda vuelve suelta a su stock.
- **Si se conserva como disfraz fijo:** después de Lavandería se crea un disfraz nuevo, "MAGO OSCURO", con código y QR propios. Las prendas pasan a ser sus piezas y dejan de ofrecerse sueltas (se guarda de qué prenda vino cada pieza).
- Más adelante se puede **desarmar** un disfraz fijo desde Inventario y las prendas vuelven a estar sueltas.

## Detalle técnico
- Datos: `tipo_disfraz` += `PRENDA`; nuevo tipo de taxonomía `categoria_prenda` con valores iniciales. Las prendas usan `categoria='accesorios'` + `categoria_vestuario` = tipo de prenda.
- Migración aditiva:
  - `alquileres`: `armado_grupo uuid`, `armado_nombre text`, `armado_destino text default 'desarmar'` (desarmar|conservar).
  - `disfraces`: `confeccion_contrato text`, `costo_confeccion numeric`, `en_confeccion boolean default false`, `armado_padre_id uuid` (la prenda forma parte de un disfraz fijo).
  - `piezas`: `prenda_origen_id uuid`.
  - RPCs SECURITY DEFINER con chequeo de permiso: `consolidar_armado(_grupo)` (crea el disfraz fijo, enlaza prendas y piezas, bloquea su alquiler suelto) y `desarmar_disfraz(_id)`.
  - Validación en el trigger de disponibilidad: rechazar prendas con `armado_padre_id` o `en_confeccion` sin vínculo al mismo contrato.
- Frontend: rama `isPrenda` en `DisfrazForm.tsx`; `ArmadoPedidoDialog.tsx` (inventario + confección rápida) en el wizard; `useCreateAlquilerGrupo` pasa campos de armado; agrupación en `ContractPDF`/`AlquilerDetailDialog`; selector de destino en Recepción; botón "Desarmar" en el detalle del disfraz; lista "En confección" en Taller.
- Tests: alta de prenda, armado con prenda nueva, bloqueo de RECIBÍ en confección, consolidar y desarmar, prenda de disfraz fijo no alquilable suelta.
