# Corregir datos del cliente antes y después de firmar, y regenerar el PDF

## Situación actual (verificada)

- El detalle del contrato (`AlquilerDetailDialog`) ya tiene "Editar datos del cliente" y botones
  "Reimprimir reserva / Reimprimir contrato", pero son dos pasos separados: al corregir el DNI no
  se ofrece regenerar el PDF, hay que acordarse de pulsar reimprimir.
- En el asistente, el aviso para editar la ficha (`FichaClienteAviso` → `ClienteEditDialog`) solo
  aparece cuando faltan datos; si el DNI está mal escrito pero es "válido" (8 dígitos), no hay
  forma de corregirlo desde el paso final.
- El diálogo de firma (`FirmaClienteDialog`) muestra Cliente y DNI, pero sin opción de corregir:
  si el cliente ve el error en pantalla, hay que cerrar todo y volver atrás.

## Qué se va a implementar

### 1. Antes de firmar: corregir desde el diálogo de firma
En el recuadro de datos del `FirmaClienteDialog` (Cliente / DNI) se agrega un botón discreto
**"Corregir datos"**. Abre el mismo formulario de cliente (nombre, DNI, teléfono, dirección);
al guardar, el diálogo de firma se actualiza al instante con los datos nuevos y el contrato se
genera ya corregido. La firma no se pierde: si ya había trazo, se conserva.

### 2. En el paso final del asistente: revisión visible
El bloque de resumen del cliente en el paso 4 muestra siempre nombre, DNI y teléfono con un botón
**"Editar"** (hoy solo aparece cuando la ficha está incompleta). Así se puede verificar y corregir
justo antes de "Confirmar firma y generar contrato".

### 3. Después de firmar: corregir y regenerar el PDF en un solo paso
En el detalle del contrato, al guardar cambios del cliente aparece la pregunta
**"Datos actualizados. ¿Generar el PDF corregido?"** con dos botones: *Generar PDF* (llama a la
reimpresión existente con los datos frescos) y *Ahora no*. Si el contrato ya se envió a Kommo, el
aviso recuerda reintentar el envío por WhatsApp con el archivo corregido.

Importante: no se modifica la firma ni el número de contrato. La firma manuscrita capturada sigue
siendo válida; solo se corrigen los datos de la ficha del cliente, que el PDF lee por id.

## Detalle técnico

- `src/components/alquileres/FirmaClienteDialog.tsx`: nuevas props `clienteId` y
  `onClienteActualizado`; botón "Corregir datos" que monta `ClienteEditDialog` sobre el diálogo de
  firma (z-index correcto, sin desmontar el `SignaturePad`).
- `src/components/alquileres/AlquilerWizard.tsx`: pasar `clienteId`/callback a
  `FirmaClienteDialog` y actualizar `cliente` en estado + draft al guardar; mostrar siempre el
  botón "Editar" en el resumen del paso 4 (no solo con `faltantesCliente.length > 0`).
- `src/components/alquileres/AlquilerDetailDialog.tsx`: en `onSaved` del `ClienteEditDialog`,
  además de invalidar queries, abrir un `AlertDialog` de confirmación que ejecute
  `handleReimprimir()` (usa `generarContratoPDFByNumero`, que relee de la base ya actualizada).
- Sin cambios en la base de datos, en `ContractPDF.ts` ni en la integración Kommo.
