# Plan aprobado: Contrato único con doble firma (ACEPTADO + RECIBÍ) — eliminar PROFORMA

Objetivo: un solo documento (**Contrato**), firmado en **dos momentos**:
1. **ACEPTADO** al reservar / aceptar condiciones (lo que hoy hace la proforma).
2. **RECIBÍ** al recoger físicamente el disfraz.

Capturar siempre **fecha y hora exacta** de cada firma e imprimirlas en el PDF.

---

## Casuísticas que se cubren

| # | Acepta (reserva) | Recoge | Documento de garantía | Comentario |
|---|---|---|---|---|
| 1 | Cliente 1 | Cliente 1 | DNI Cliente 1 | Caso ideal |
| 2 | Cliente 1 | Cliente 2 (familiar) | DNI Cliente 1 | Titular deja su doc aunque no recoja |
| 3 | Cliente 1 | Cliente 2 | DNI de un tercero | El que recoge trae doc de respaldo de otra persona |
| 4 | Cliente 1 | Cliente 2 | DNI/Brevete/Pasaporte de Cliente 2 | El que recoge deja su propio doc |
| 5 | — (sin reserva previa) | Cliente 1 | DNI Cliente 1 | Walk-in: acepta y recoge en el mismo acto |
| 6 | Cliente 1 | Cliente 1 | EFECTIVO | Garantía monetaria, sin doc |
| 7 | Cliente 1 | Representante de empresa | DNI representante o RUC | Recojo institucional |
| 8 | Cliente 1 (firmó ACEPTADO) | Cancela, nunca recoge | — | Contrato anulable, disfraz vuelve a disponible |
| 9 | Cliente 1 | Cliente 2 sin documento válido | — | Sistema **bloquea RECIBÍ** sin garantía |
| 10 | Cliente 1 acepta con DNI, llega y deja Brevete | Cliente 1 | Brevete | Permite actualizar tipo/n° al momento de RECIBÍ |

---

## Cambios

### 1) Base de datos — ya aplicada
Nuevas columnas en `alquileres`:
- `firma_recibi`, `firma_recibi_at`, `firma_recibi_by`
- `recoge_nombre`, `recoge_doc_tipo`, `recoge_doc_numero`, `recoge_relacion`
- `garantia_titular_nombre`, `garantia_titular_relacion`

### 2) `ContractPDF.ts`
- Eliminar `ProformaData`, `generarProformaPDFAsync`, `generarProformaPDF`, `generarProformaPDFFromAlquiler`.
- `drawFirmas`: rediseñar para mostrar **bajo cada línea** nombre + tipo+N° de doc + relación (solo en RECIBÍ si ≠ TITULAR) + `Firmado/Recibido: dd/mm/yyyy HH:MM` exacto.
- `ContractData` y `AlquilerForPDF` extienden firma_recibi, recoge_*, garantia_titular_*.
- En la zona de **MONTOS / GARANTÍA**, si `garantia_titular_relacion = TERCERO` o `QUIEN_RECOGE`, agregar una línea: *"Garantía a nombre de: NOMBRE — TIPO N° XXXX — Relación: TERCERO"*.

### 3) `useAlquileres.ts`
- Extender `Alquiler`, `AlquilerInsert`, `AlquilerGrupoInsert`, `GenerarContratoPayload` con los nuevos campos.
- Nuevo hook `useFirmarRecibi`: actualiza `firma_recibi*`, `recoge_*`, `garantia_*` (si cambian al recoger), inserta movimiento `salida` si no existe, y descarga PDF reimpreso con ambas firmas.

### 4) `AlquilerWizard.tsx`
- Quitar import y uso de `generarProformaPDFFromAlquiler`.
- `requiresFirma = true` siempre (también para reservas con traslado): el cliente firma **ACEPTADO** al crear.
- En Step 3 (Garantía): añadir selector "A nombre de quién está la garantía" con 3 chips: `Titular del contrato` / `Quien recoge` / `Tercero`. Si "Tercero", aparece input `Nombre del titular`. Si tipo = Efectivo, se oculta.
- Generar Contrato (no proforma) tanto para directos como para reservas con traslado; persistir `firma_cliente*` en **todas** las filas creadas.
- Textos del Step 4 y botón: *"Generar contrato y firmar ACEPTADO"* / *"Generar reserva y firmar ACEPTADO"*.

### 5) `AlquilerDetailDialog.tsx`
- Eliminar modo `proforma` y `handleProforma`.
- 3 estados visibles según firmas:
  - **Pendiente ACEPTADO** (no `contrato_generado_at`) → botón *"Generar contrato (firma ACEPTADO)"*.
  - **Pendiente RECIBÍ** (`contrato_generado_at` y no `firma_recibi`) → botón *"Entregar y firmar RECIBÍ"*.
  - **Completo** → *"Reimprimir contrato"* + *"Editar"*.
- Indicar visualmente fechas y horas de cada firma.

### 6) `EntregaRecibiDialog.tsx` (nuevo)
Diálogo rápido para el RECIBÍ:
1. Chips: `Es el mismo titular` / `Otra persona`. Si "Otra persona": nombre, tipo doc, n° doc, relación (FAMILIAR / TERCERO / REPRESENTANTE).
2. Confirmar/actualizar garantía (tipo, n°, titular).
3. SignaturePad → Confirmar entrega.
4. Validaciones: requiere garantía registrada; requiere disfraz recepcionado si tenía traslado.
5. Al confirmar: `useFirmarRecibi` + reimprime PDF.

### 7) `Alquileres.tsx`
- Cablear botón "Entregar y firmar RECIBÍ" para abrir el nuevo diálogo.

---

## Fuera de alcance
- Devolución / Recepción (eso es a la entrega de retorno, no a RECIBÍ).
- Crear automáticamente al "tercero" o "quien recoge" como Cliente; se guarda como texto.
- Las dos firmas son a nivel de número de contrato; el flujo multi-disfraz no cambia.
