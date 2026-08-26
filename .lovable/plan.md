# Inventario técnico (solo lectura) — Disfraces Julissa

No se modificó ningún archivo, tabla, función ni configuración.

## Resumen de las 4 capas

| Capa | Estado |
|---|---|
| Frontend | React 18 + Vite + TypeScript + Tailwind + shadcn/Radix, React Query. Módulos por página en `src/pages`, componentes de negocio en `src/components/<modulo>`, hooks de datos en `src/hooks`, reglas puras en `src/lib`. |
| Base de datos | Postgres gestionado por Lovable Cloud (Supabase por debajo). ~30 tablas en `public`, RLS activo, lógica dura en triggers y funciones `SECURITY DEFINER`. |
| Generación de PDFs | 100% en el navegador con jsPDF, en `src/components/alquileres/ContractPDF.ts` (1369 líneas). Se sube al bucket `contratos` solo cuando se envía a Kommo. |
| Integración Kommo | Existe y está en producción para el flujo saliente (contrato → lead). El flujo entrante (webhook → prereserva → conversión) está escrito pero INERTE: su SQL sigue en `supabase/sql-pendiente/` y las tablas no existen en la base. |

Backend: **Lovable Cloud** (Supabase administrado). Cliente único en `src/integrations/supabase/client.ts`; no hay servidor Node/Python propio. Toda la lógica servidor vive en Edge Functions (Deno) y en funciones Postgres.

---

## 1. Alquileres / reservas — EXISTE

- Archivos: `src/pages/Alquileres.tsx`, `src/components/alquileres/AlquilerWizard.tsx` (1232 líneas, 4 pasos), `AlquilerDetailDialog.tsx`, `CancelarAlquilerDialog.tsx`, `DisfrazPicker.tsx`; hook `src/hooks/useAlquileres.ts` (904 líneas); reglas en `src/lib/recibi.ts`, `src/lib/cancelacion.ts`, `src/lib/fechas.ts`.
- Tablas: `alquileres` (una fila por disfraz, agrupadas por `numero_contrato`), con FKs a `clientes`, `disfraces`, `traslados`, `ubicaciones`.
- Funciones DB: `fn_validate_alquiler_disponible`, `sync_alquiler_to_disfraz`, `sync_disfraz_alquiler`, `fn_protect_disfraz_estado`, `cancelar_alquiler_contrato(_numero_contrato, _motivo)`, auditoría `fn_audit_alquileres_trigger`.
- Flujo: wizard (cliente → disfraces → fechas/pago → resumen) → inserta N filas `reservado`/`activo` → firma ACEPTADO → contrato → entrega (RECIBÍ) → devolución. El estado del disfraz se sincroniza en ambos sentidos por trigger. Cancelación solo por RPC atómica, bloqueada si hay `firma_recibi` o traslado con movimiento físico.
- Multi-disfraz: soportado; una sola firma por contrato.

## 2. Clientes — EXISTE

- Archivos: `src/hooks/useClientes.ts`, `src/components/alquileres/ClientePicker.tsx` (detección de duplicados por DNI/RUC, nombre y teléfono), `ClienteEditDialog.tsx`, validación en `src/lib/cliente.ts` (DNI 8, CE, RUC 11; bloquea `00000000`).
- Tabla: `clientes` (nombre, dni, telefono, email, direccion, `activo`, `acepta_datos_personales*`, `kommo_contact_id`, `kommo_lead_id`).
- Flujo: alta o selección dentro del wizard; edición también posible desde el diálogo de firma y desde el detalle del contrato, con regeneración del PDF. Borrado lógico con `activo`.

## 3. Generación de contratos PDF — EXISTE

- Archivo: `src/components/alquileres/ContractPDF.ts`; funciones clave `buildContratoBlobByNumero(numeroContrato, extra)` y helpers de tablas/encabezado/QR/cláusulas.
- Tablas leídas: `alquileres` + `clientes` + `disfraces` (+ piezas/ubicaciones según el bloque).
- Almacenamiento: bucket `contratos`, ruta estable `${numero_contrato}/${tipo}.pdf` (`contratoPdfPath` en `src/lib/kommoContrato.ts`). Snapshot inmutable por momento; límite de 10 MB y validación de `application/pdf`.
- Flujo: se arma en el cliente al firmar (ACEPTADO y RECIBÍ), se sube solo en el primer disparo de cada momento.

## 4. Primera firma (ACEPTADO) — EXISTE

- Archivos: `FirmaClienteDialog.tsx` + `SignaturePad.tsx` (canvas → PNG dataURL), checkbox obligatorio de términos y visor de cláusulas (`CONTRATO_CLAUSULAS` en `src/lib/constants.ts`), consentimiento opcional de datos personales.
- Columnas: `alquileres.firma_cliente`, `firma_cliente_at`, `firma_cliente_by`, `contrato_generado_at`; en `clientes`, `acepta_datos_personales`.
- Función: mutación de firma en `useAlquileres.ts`; al persistir, `sync_alquiler_to_disfraz` marca el disfraz como `alquilado`.
- Flujo: paso 4 del wizard → firma → PDF → disparo Kommo tipo `ACEPTADO` (no bloqueante).

## 5. Segunda firma / entrega (RECIBÍ) — EXISTE

- Archivos: `EntregaRecibiDialog.tsx` (570 líneas), `useFirmarRecibi` en `useAlquileres.ts`, elegibilidad centralizada en `src/lib/recibi.ts`; continuidad "el cliente se lo lleva ahora" desde el wizard vía `src/pages/Alquileres.tsx`.
- Columnas: `firma_recibi`, `firma_recibi_at`, `firma_recibi_by`, `recoge_nombre`, `recoge_doc_tipo`, `recoge_doc_numero`, `recoge_relacion`.
- Flujo: una firma grupal cubre todos los disfraces elegibles del contrato; valida traslado pendiente (con forzado confirmado), registra movimientos y dispara Kommo tipo `RECIBI`.

## 6. Garantías — EXISTE (parcial por diseño)

- Columnas: `alquileres.garantia`, `garantia_tipo`, `garantia_doc`, `garantia_titular_nombre`, `garantia_titular_relacion`, `garantia_titular_doc_tipo`, `garantia_titular_doc_numero`.
- Se captura únicamente en `EntregaRecibiDialog` (momento RECIBÍ). En el paso 4 aparece como "Garantía: PENDIENTE".
- No existe tabla de pagos/saldos (`alquiler_pagos` **no existe**): `total` y `a_cuenta` son campos planos, sin historial de pagos posteriores.

## 7. Integración Kommo / amoCRM — EXISTE (saliente activa, entrante inerte)

- Frontend: `src/lib/kommoContrato.ts` (idempotencia y disparo), `src/hooks/useKommoEnvios.ts`, `KommoEnvioStatus.tsx`, `KommoPendientesPanel.tsx`, `src/components/kommo/KommoTestPanel.tsx` + `src/pages/KommoTest.tsx`.
- Backend compartido: `supabase/functions/_shared/kommo.ts` (568 líneas: contactos, leads, notas, upload por chunks, verificación de adjunto, etapas, clasificación de errores), `envio-cola.ts` (cola, reintentos, backoff, rescate de colgados), `contrato-lead.ts`, `chunk.ts` (partes de 480 KiB), `kommo-webhook.ts`, `prereserva.ts`.
- Tabla: `kommo_envios` (uno por `numero_contrato` + `tipo` ACEPTADO/RECIBI, con `estado`, `intentos`, `pdf_path`, `kommo_file_uuid`, `kommo_version_uuid`, `proximo_intento_at`, `mensaje_usuario`, `reintentable`).
- Flujo saliente: firma → PDF → upload al bucket → fila en `kommo_envios` → `kommo-send-contrato` → contacto/lead + subida por chunks + nota con adjunto + verificación → `enviado_kommo`. Errores nunca bloquean la firma; `kommo-retry-queue` reprocesa.
- Flujo entrante (Flujo A, redes sociales): código completo pero **inerte**. Las tablas `kommo_prereservas` / eventos inbound **no existen** en la base; su SQL sigue en `supabase/sql-pendiente/20260819_kommo_inbound_prereservas.sql`, junto con la RPC `convert_kommo_prereserva` que la Edge Function `kommo-convert-prereserva` ya invoca.

## 8. Edge Functions — EXISTEN (14)

Kommo: `kommo-send-contrato`, `kommo-retry-queue` (verify_jwt=false, para cron), `kommo-sync-lead`, `kommo-inbound` (webhook público), `kommo-process-inbound`, `kommo-convert-prereserva`, `kommo-update-test`.
Otras: `admin-create-user`, `admin-update-user`, `admin-reset-password`, `dashboard-metrics`, `module-usage-by-user`, `drive-sync-fotos`, `suggest-subcategorias`.
Autorización por módulo/acción en `_shared/authorize.ts`; configuración de JWT en `supabase/config.toml`.

## 9. Variables / secretos de Kommo

Leídos por código:
- Credenciales: `KOMMO_SUBDOMAIN`, `KOMMO_ACCESS_TOKEN`, `KOMMO_WEBHOOK_SECRET`.
- Embudo: `KOMMO_PIPELINE_ID`, `KOMMO_STAGE_DATOS_CLIENTE_ID`, `KOMMO_STAGE_ACEPTADO_ID`, `KOMMO_STAGE_ENTREGADO_ID`.
- Campos personalizados: `KOMMO_FIELD_DNI`, `KOMMO_FIELD_DIRECCION`, `KOMMO_FIELD_CONTRATO`, `KOMMO_FIELD_CONTRATO_ESTADO`, `KOMMO_FIELD_FECHA_RECOGE`, `KOMMO_FIELD_FECHA_DEVUELVE`, `KOMMO_FIELD_SKU`, `KOMMO_FIELD_A_CUENTA`, `KOMMO_FIELD_MEDIO_PAGO`.
- Pruebas: `KOMMO_TEST_LEAD_ID`, `KOMMO_TEST_FIELD_ID`.

Todas se leen con `envNumber()` / `Deno.env.get()` y degradan a `null` si faltan (no rompen el envío, pero desactivan mover etapa o escribir campos). Valores de embudo ya identificados en Kommo: pipeline `12309759`; etapas 8 `110350100`, 9 `96344683`, 10 `95238179`.

## 10. Campos tipo lead_id / pipeline_id / status_id

- Existen en la base: `clientes.kommo_contact_id`, `clientes.kommo_lead_id`, `alquileres.kommo_lead_id`, `kommo_envios.kommo_lead_id`, `kommo_envios.kommo_contact_id`, `kommo_envios.kommo_file_uuid`, `kommo_envios.kommo_version_uuid`.
- `pipeline_id` / `status_id` / `old_status_id` **no existen como columnas**: solo se parsean en memoria desde el webhook (`_shared/kommo-webhook.ts`) y están declarados en el SQL pendiente de prereservas.

---

## Conclusión

Backend = Lovable Cloud (Supabase). Frontend React/Vite. PDFs con jsPDF en cliente + bucket `contratos`. Kommo saliente operativo con cola idempotente y reintentos; Kommo entrante y la conversión de prereservas están listos en código pero desactivados por falta de la migración SQL. No hay módulo de pagos/saldos ni captura de garantía antes de la entrega.
