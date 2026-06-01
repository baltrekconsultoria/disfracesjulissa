## Diagnóstico

**Por qué el PDF salió distinto al preview v3 aprobado:**

- El preview v3 era un PNG compuesto en Python/PIL — un diseño nuevo: encabezado navy/azul oscuro, cajas redondeadas, 4 columnas de montos (TOTAL/A CUENTA/RESTA/SALDO), ícono de saco, 5 condiciones cortas en rojo y línea "¡Gracias por su preferencia!".
- En la implementación reutilicé el código jsPDF anterior (layout tipo boleta crema con cláusulas largas), solo cambié el logo. Por eso visualmente no coinciden.

**Por qué no salen las piezas del disfraz:**

- `useAlquileres.useAlquiler()` selecciona `disfraces(sku, nombre, talla, ubicacion_id, precio_alquiler)` pero **no incluye `piezas`**.
- Las piezas se guardan en una tabla separada `piezas` (FK a `disfraz_id`), no como columna del disfraz.
- `ContractPDF.ts` lee `a.disfraces?.piezas` que siempre llega `undefined`.

## Plan

### 1. Rehacer `ContractPDF.ts` para clonar el preview v3 en jsPDF

Nuevo layout (A4 portrait, márgenes 12 mm), todo en navy `#1F3A66` + rojo `#C5252C` + blanco:

- **Header** (cinta superior con borde inferior navy):
  - Logo a la izquierda (24×24 mm, transparente).
  - Bloque central con "DISFRACES COMERCIAL JULISSA S.A.C." (navy bold), "MUÑECOS PUBLICITARIOS" (navy), e ícono+texto para dirección, web y email.
  - Columna central: "CONTRATO" navy bold grande, debajo "N°" navy + número en rojo.
  - Columna derecha: "DISFRACES - VESTUARIOS / TEATRO - CINE - TELEVISION / EN 24 HORAS" (rojo bold) y "R.U.C. 20451717368" navy.
  - Tab navy "GARANTÍA" inclinada en esquina superior derecha del bloque cliente.

- **Caja Cliente** (rounded rect, borde navy 0.5pt): filas Nombre/Telf, Doc., Dirección, Fecha + cajita S/ a la derecha.

- **Caja ALQUILER DE** (rounded rect, título "ALQUILER DE:" rojo bold): subfila "DISFRAZ:" con SKU y "Nombre del disfraz / personaje:" con nombre+talla.

- **Caja DETALLES** (rounded rect, título "DETALLES:" rojo): a la izquierda ícono de saco/disfraz (SVG/PNG pequeño en `src/assets/disfraz-icon.png`), a la derecha texto "Incluye las siguientes piezas y accesorios:" y bullets con cada pieza.

- **Fila de 4 cajas** (borde superior navy, divisores verticales finos): TOTAL · A CUENTA · RESTA · SALDO (Garantía), montos en rojo bold con "S/." prefijo.

- **Fila de 3 cajas**: ACTIVIDAD / EVENTO · RECOGE (Fecha y Hora) · DEVUELVE (Fecha y Hora).

- **CONDICIONES** (título rojo bold, 5 ítems numerados, texto navy 8pt — versión corta del preview):
  1. El alquiler es por el periodo y fecha indicada. La prórroga está sujeta a disponibilidad y a cargos adicionales.
  2. El cliente se compromete a devolver el disfraz completo, limpio y en las mismas condiciones en que fue entregado.
  3. En caso de pérdida, robo o daño total/parcial de las piezas, el cliente asumirá el costo de reposición o reparación.
  4. La garantía será devuelta al momento de la revisión y conformidad del disfraz y accesorios al ser entregados.
  5. La empresa no se responsabiliza por accidentes, mal uso o deterioro ocasionado durante el evento.

- **Firmas**: dos líneas con "Aceptado" / "Recibí Conforme" + "DNI: ........." debajo de cada una.

- **Footer**: "¡Gracias por su preferencia!" en cursiva rojo, centrado.

Mismo encabezado y caja de condiciones se reutilizan para la Proforma (manteniendo el banner amarillo "NO ES CONTRATO" arriba).

### 2. Traer piezas al generar el PDF

En `ContractPDF.ts`, convertir `generarContratoPDFFromAlquiler` y `generarProformaPDFFromAlquiler` en `async` (ya lo son internamente). Antes de dibujar:

```ts
const { data: piezas } = await supabase
  .from("piezas")
  .select("nombre")
  .eq("disfraz_id", a.disfraz_id)
  .eq("activo", true)
  .order("orden", { ascending: true });
```

Pasar `piezas.map(p => p.nombre)` al payload. Si no hay piezas, mostrar "Sin piezas registradas" en la caja DETALLES.

(Alternativa más limpia: añadir el join a `useAlquiler` con `disfraces(sku, nombre, talla, ubicacion_id, precio_alquiler, piezas(nombre, orden))`; lo prefiero porque evita una request extra y deja el PDF síncrono respecto a datos.)

**Decisión técnica:** uso el join en `useAlquiler` y también en la query de lista de `Alquileres` solo cuando se requiera (no para la tabla). Para el PDF basta con un fetch puntual desde `ContractPDF.ts` usando `disfraz_id` ya presente en el alquiler — más simple y sin tocar otros consumidores.

### 3. Activo gráfico del saco

Generar `src/assets/disfraz-icon.png` (transparente, ~256×256, silueta de saco navy con corbatín, estilo del preview). Se incrusta vía import + dataURL como el logo.

### 4. Archivos a modificar

- `src/components/alquileres/ContractPDF.ts` — rehacer layout completo, sumar fetch de piezas, exportar funciones async.
- `src/components/alquileres/AlquilerDetailDialog.tsx` — los handlers `handleProforma` / `handleContrato` deben hacer `await` (ya son fire-and-forget, así sigue OK con `void`).
- `src/assets/disfraz-icon.png` — nuevo (generado con imagegen, fondo transparente).
- `src/lib/constants.ts` — añadir `CONTRATO_CLAUSULAS_CORTAS` (las 5 del preview) sin tocar las largas existentes por si se usan en otro lado.

### 5. Verificación

- Generar el contrato del alquiler de prueba DJ-000659 y comparar visualmente contra `contrato_preview_v3.png`.
- Confirmar que aparezcan las piezas reales del disfraz (no la lista demo "Sombrero, Capa, Guantes…").
- Confirmar legibilidad de las 5 condiciones a tamaño A4 real.
