## Diagnóstico

Verifiqué DJ-000602 en la base de datos:

- Contrato **000169** → `estado = activo`
- Traslado interno → `estado = recepcionado`
- Disfraz → `estado_alquiler = alquilado`

El flujo de datos **ya funciona**: cuando recepcionas el traslado, el trigger `fn_traslado_aplicar_recepcion` activa el alquiler automáticamente (`reservado → activo`). El problema es de **UI** y de **documento generado**:

1. Hoy el wizard de alquiler genera **siempre el mismo PDF de contrato definitivo**, incluso cuando el disfraz aún debe trasladarse y el cliente no se lo lleva.
2. La página `/alquileres` es una tabla de solo lectura — no hay botón para ver el detalle ni reimprimir.

La devolución se mantiene en **Recepción** (sin cambios).

## Objetivo

Diferenciar dos momentos del ciclo y darle a Alquileres las acciones que faltan:

1. **Reserva con traslado interno** → al crear el contrato, generar una **Proforma simple** (no es contrato firmable, es un comprobante interno de reserva).
2. **Entrega al cliente** → cuando el disfraz ya está en el almacén operativo y el cliente viene a recoger, generar el **Contrato definitivo** (el PDF actual de `ContractPDF.ts`).
3. **Acciones por fila en Alquileres** → ver detalle e imprimir una copia cuando se necesite.

## Cambios propuestos (solo frontend)

### 1. `src/components/alquileres/ContractPDF.ts` — dos documentos

Mantener el contrato actual y agregar la proforma:

- **`generarContratoPDF(...)`** (ya existe) — contrato definitivo, sin cambios.
- **`generarProformaPDF(...)`** (nuevo) — documento simple, una página, claramente marcado:
  - Título: **"PROFORMA DE RESERVA"** + marca de agua o banda "NO ES CONTRATO".
  - Datos: nº de reserva (= `numero_contrato`), cliente, garantía declarada, disfraz (SKU + nombre + talla), fechas tentativas recoge/devuelve, total/a cuenta/resta, almacén origen, almacén destino, fecha límite de traslado.
  - Nota explícita: *"Este documento confirma la reserva. El contrato definitivo se firma al momento de entregar el disfraz al cliente."*
- **`generarContratoPDFFromAlquiler(alquiler)`** (nuevo helper) — arma el payload desde el registro de BD para que el wizard y el botón de reimpresión usen la misma fuente.

### 2. `src/components/alquileres/AlquilerWizard.tsx` — elegir PDF según flujo

En `handleConfirm`, después de crear el alquiler:

- Si `disfraz.requiere_traslado === true` → llamar a `generarProformaPDF(...)`.
- Si no → llamar a `generarContratoPDF(...)` (comportamiento actual).

Actualizar el texto del paso 4 (resumen) y el botón final para reflejar qué documento se descargará ("Generar reserva y proforma" vs "Generar contrato y PDF").

### 3. `src/pages/Alquileres.tsx` — columna de acciones

Nueva columna "Acciones" con `DropdownMenu` por fila:

- **Ver detalle** → abre `AlquilerDetailDialog`.
- **Imprimir copia** → según el estado del alquiler y del traslado vinculado:
  - Si `requiere_traslado` y el traslado aún no está `recepcionado` → reimprime **Proforma**.
  - En cualquier otro caso → reimprime **Contrato definitivo**.

Las acciones de escritura quedan ocultas para usuarios sin `usePermissions("alquileres", "write")`.

### 4. `src/components/alquileres/AlquilerDetailDialog.tsx` (nuevo)

- Recibe `alquilerId`, usa `useAlquiler(id)` (ya existe en `useAlquileres.ts`).
- Muestra: nº contrato, cliente (nombre, DNI, teléfono, dirección), garantía (tipo + documento), disfraz (SKU, nombre, talla), fechas recoge/devuelve, total/a cuenta/resta, almacén origen/destino, badge de traslado y su estado (`pendiente / en_transito / recepcionado`), actividad, detalles, notas.
- Botones:
  - **Imprimir proforma** (visible solo si la entrega aún no se concreta).
  - **Imprimir contrato** (visible cuando el disfraz ya está en el almacén destino o el alquiler ya pasó por `activo`).
  - **Cerrar**.

### 5. Ajuste menor en `useAlquileres.ts` (hook `useAlquiler`)

Extender el `select` para traer también `traslados!alquileres_traslado_id_fkey(estado, almacen_destino_id)` y poder decidir en el diálogo qué botón mostrar sin consultas extra.

## Fuera de alcance

- Devolución / cierre del contrato → se mantiene en **Recepción**.
- No se tocan triggers, RLS ni la lógica de creación de alquileres/traslados.
- No se cambian los módulos Recepción, Traslados ni Lavandería.
- No se agregan estados nuevos al alquiler — la diferencia "proforma vs contrato" se basa solo en `requiere_traslado` + estado del traslado.

## Resultado esperado para DJ-000602 (contrato 000169)

- Como el traslado ya está `recepcionado` y el alquiler `activo`, en `/alquileres` aparecerá la acción **Imprimir contrato** lista para el momento en que el cliente venga a recoger.
- Para futuros alquileres con traslado interno: al crear la reserva se descarga la **Proforma**, y el **Contrato definitivo** se imprime desde Alquileres al momento de la entrega.
