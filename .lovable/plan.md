## Problema

Hoy la garantía (tipo, monto, N° de documento, y datos del tercero si aplica) se captura en el **paso 3 del wizard de Nuevo contrato**, pero en la práctica el cliente recién deja físicamente los documentos / efectivo **cuando va a recoger el disfraz**, no al momento de reservar. Esto fuerza al operador a inventar datos o dejarlos en blanco, y obliga a editar el contrato más tarde.

## Solución

Mover **toda** la captura de garantía al diálogo **RECIBÍ** (entrega del disfraz). En el wizard ya no se piden datos de garantía. El contrato preliminar imprime la fila GARANTÍA como **"PENDIENTE DE ENTREGA"**.

---

## 1. Wizard de Nuevo contrato — quitar bloque de Garantía

Archivo: `src/components/alquileres/AlquilerWizard.tsx`.

- Eliminar del paso 3 todo el bloque de garantía: el `ToggleGroup` de tipos, el input N° documento, el input Monto, y todo el sub-panel "¿El documento de garantía es de otra persona?" (líneas ~781–959).
- Eliminar del estado `form` los campos `garantia_tipos`, `garantia_doc`, `garantia_monto`, `garantia_es_tercero`, `garantia_titular_nombre`, `garantia_titular_doc_tipo`, `garantia_titular_doc_numero`, `garantia_titular_relacion` y todas sus referencias (validaciones, refs, autocompletado de DNI, resumen en paso 4).
- En el **resumen (paso 4)**, reemplazar la línea de garantía por:
  `Garantía: PENDIENTE — se registrará al firmar RECIBÍ`.
- En el `submit` del wizard (crear y editar), **no** mandar campos de garantía al hook.
- Conservar todo lo demás del paso 3 (fechas, total, a cuenta, medio de pago, detalles, notas).

## 2. Diálogo RECIBÍ — agregar captura completa de garantía

Archivo: `src/components/alquileres/EntregaRecibiDialog.tsx`.

Agregar, antes de la sección actual "Garantía a nombre de", un bloque nuevo **"Garantía recibida"**:

- **Tipo de garantía** (ToggleGroup multi-select, máx. 2): DNI / Brevete / Pasaporte / Efectivo / Otro. Misma regla del wizard actual: solo un tipo documental + opcional Efectivo.
- **N° de documento** (uppercase, requerido si hay tipo documental). Auto-prellena con `cliente.dni` cuando el tipo es DNI y aún está vacío.
- **Monto S/** (numérico, requerido si está marcado Efectivo).
- Mantener intacta la sección **"Garantía a nombre de"** (Titular / Quien recoge / Tercero) que ya existe, y extenderla para que también capture **Tipo y N° de documento del tercero** cuando se selecciona Tercero o Quien recoge (ya planificado en plan anterior; se consolida aquí).
- Si tercero: al confirmar, sobrescribir `garantia_doc` con el N° del tercero para que el PDF imprima el documento correcto.

**Validaciones en `handleSubmit`:**
- Si el contrato no tiene garantía aún (`!alquiler.garantia_tipo`), exigir al menos un tipo seleccionado.
- Documento requerido si hay tipo documental.
- Monto requerido si hay Efectivo.
- N° del tercero requerido si el titular de la garantía no es el cliente.

## 3. Hook `useFirmarRecibi` — persistir garantía completa

Archivo: `src/hooks/useAlquileres.ts`.

Extender `FirmarRecibiPayload` con: `garantia_tipo`, `garantia_doc`, `garantia` (monto). El hook ya soporta los campos del titular; añadir estos tres al `update` y dejarlos opcionales.

## 4. PDF — mostrar "PENDIENTE DE ENTREGA" en contrato preliminar

Archivo: `src/components/alquileres/ContractPDF.ts`, función `drawMontosRow` (~línea 416).

- Si `garantiaTipo` es vacío/null **y** no hay `garantiaDoc` ni monto → renderizar la columna **GARANTÍA** con valor `"PENDIENTE"` y segunda línea `"DE ENTREGA"` (estilo discreto, mismo formato de columna).
- Si hay datos, el render actual se mantiene idéntico.
- La línea "Garantía a nombre de: NOMBRE — DOC N° XXXX (RELACIÓN)" en la sección RECIBÍ se mantiene (ya planificada): solo aparece cuando el alquiler tiene `garantia_titular_nombre` y no es el cliente.

## 5. Detalle de alquiler

Archivo: `src/components/alquileres/AlquilerDetailDialog.tsx`.

Si el alquiler no tiene tipo de garantía y no tiene `firma_recibi`, mostrar el badge **"Garantía pendiente — se registra al RECIBÍ"**. Cuando ya esté firmado, mostrar tipo + N° + monto + titular (si tercero) como hoy.

---

## Detalles técnicos

**Archivos modificados:**
- `src/components/alquileres/AlquilerWizard.tsx` — eliminar bloque garantía del paso 3 y su estado/validaciones.
- `src/components/alquileres/EntregaRecibiDialog.tsx` — agregar bloque "Garantía recibida" (tipo + N° + monto) y validaciones; integrar campos del tercero (tipo doc + N°).
- `src/hooks/useAlquileres.ts` — `FirmarRecibiPayload` acepta `garantia_tipo`, `garantia_doc`, `garantia`.
- `src/components/alquileres/ContractPDF.ts` — `drawMontosRow` muestra "PENDIENTE DE ENTREGA" si no hay datos.
- `src/components/alquileres/AlquilerDetailDialog.tsx` — badge "Garantía pendiente".

**Sin cambios en:**
- Base de datos (todos los campos ya existen; solo cambia *cuándo* se llenan).
- RLS, edge functions, traslados, inventario.
- Generación de `numero_contrato`, firma del cliente, ni flujo de traslado interno.

**Sin riesgo conocido:** contratos antiguos ya firmados con datos de garantía siguen mostrándose igual. Contratos nuevos quedarán con garantía vacía hasta RECIBÍ, lo cual es el comportamiento deseado.

---

## Fuera de alcance

- Recordatorio/alerta visual en la lista de alquileres para contratos con garantía pendiente más de N días (se puede agregar después si hace falta).
- Captura de foto del documento.
- Cualquier cambio en el módulo de Inventario propiamente dicho (el módulo afectado realmente es Alquileres, aunque el usuario lo llame "inventario").
