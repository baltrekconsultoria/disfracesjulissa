# AGENTS.md — reglas técnicas

## Campaigns (Commercial V5)
- Keep commercial tabs mounted and derive the active tab from the URL, defaulting to classification. Why: switching tabs must preserve selected clients, filters and unsaved forms.
- Use V5 administrative RPCs with captured revision checks and append-only campaign/consent history; storage activation never enables outbound execution. Why: prevent silent overwrites and coupling consent storage to sending.
- Build real potential from the administrative V2 RPC plus paginated birthdays; evaluate latest consent evidence against current non-shared phone, but keep execution at zero until an approved sender exists. Why: commercial matches, recorded consent and executable recipients are distinct.
- Reuse V2 classification and V4 eligibility; synthetic fixtures never certify real identity or consent, and real audience remains blocked without independently evidenced promotional consent. Why: contracts, birthdays and chat history are not marketing opt-in.

- Campaign Kommo IDs live only in `supabase/functions/_shared/campana-config.ts` (bot 209475, template 145739, source 31554) and BAJA revocation only via service-role `revocar_por_baja_v5`, idempotent per message. Why: one verified source of IDs; opt-out must never grant consent.
- Campaign execution (prepared in `docs/comercial-v5/sql/02_campanas_ejecucion.sql`): approval bound to revision+content+audience+template+promotion version; private queue claimed only by service_role with SKIP LOCKED, revalidated before the external call made outside any transaction; HTTP 202 is `solicitud_aceptada`, uncertain is never auto-retried; Kommo Salesbot on the contact with an approved WABA template is the only sender. Why: Kommo exposes no delivery status and accepted messages cannot be recalled.
- QA authorizations live outside commercial consent, bind client+contact+phone+campaign+revision, expire within 48h and are consumed immediately before the sole external attempt; BAJA revokes commercial and QA grants for the whole number. Why: a test must never become promotional opt-in or permit another attempt after an uncertain outcome.
- Exclusive QA uses a durable per-window processing gate before remote GETs and atomic service-only consumption; private V5 checks call the internal V2 base, not the admin RPC. Errors require explicit safe review, legacy workers exclude QA, and consumed/uncertain requests never resume. Why: service calls lack an end-user UID, and reloads/crashes must not repeat a POST.
- General campaign execution runs only through `kommo-campana-ejecutar`: admin-started, self-chained server batches under a per-campaign lease (no cron, no date scheduling). Every send requires the private switch `campanas_envio_habilitado`, checked in SQL at transition, claim and pre-send confirmation; the Kommo contact's phones must equal the consented number; uncertain results are never retried; the configurable frequency limit applies across campaigns. Why: browser-independent processing without duplicate or indiscriminate sends.
- Translate QA identity rejection in the frontend adapter without changing the server code, submitted identity or retry behavior. Why: a readable failure must never bypass identity safeguards.

## Integración Kommo / WhatsApp
- Kommo (Salesbot o plantilla aprobada) es el ÚNICO emisor de WhatsApp; Lovable nunca envía mensajes. Por qué: un solo canal auditable y sin duplicados.
- Subdirectories have their own AGENTS.md; read `supabase/functions/AGENTS.md` before changing Kommo/Edge code.
- Keep inbound configuration diagnostics in the processor-local read-only module, reuse the production pilot interpreters, and authorize administrators before reading configuration; expose only operational states, never credential values. Why: preflight observability must not claim events or change processing safeguards.
- Continuous inbound uses an independent private control, explicit receipt cutoff, internally authenticated entrypoint and non-expiring singleton worker; manual processing is blocked while the continuous control or worker is active, and crash recovery requires explicit reconciliation. Why: historical events and late workers must never race automatic identity creation; production activation is a separate authorized phase.

## Precios
- Los ajustes masivos de precio solo pasan por las RPC `aplicar_ajuste_precio` / `revertir_ajuste_precio`, que guardan lote y detalle antes→después. Por qué: trazabilidad y deshacer exacto sin pisar cambios posteriores.

## Fechas hacia Kommo
- Toda fecha de negocio enviada a campos Kommo type=date pasa por `fechaNegocioAKommoEpoch` (00:00 America/Lima, validación estricta). Por qué: enviar 00:00 UTC hacía que Kommo guardara el día anterior.

## Teléfonos
- Política única frontend/backend: Perú (+51) predeterminado y solo celulares (9 dígitos empezando en 9); extranjeros validados por país con libphonenumber-js en `src/lib/telefono.ts`; se guarda siempre E.164. El backend (`normalizePhone` en `_shared/kommo.ts`) acepta la forma E.164 (8–15 dígitos con «+») además de los formatos peruanos históricos, sin rechazar lo que el frontend validó. Por qué: un fijo o un celular incompleto firmaba el contrato y Kommo lo rechazaba al enviar (caso 000697).

## Exportaciones
- Las descargas Excel/PDF usan `BotonDescargar` + `traerTodo` y reutilizan las funciones `fetchX` de cada hook con los mismos filtros de pantalla. Por qué: lo descargado coincide siempre con lo filtrado, sin duplicar consultas.

## Importación de inventario
- La carga masiva por Excel valida en el navegador (`src/lib/importarInventario.ts`) y crea solo vía la RPC `importar_disfraces`, que revalida y es todo-o-nada; nunca edita disfraces existentes. Por qué: evitar lotes a medias y no tocar inventario actual.
- Completar ubicación/piezas en grupo solo vía RPC `completar_disfraces_masivo` (disfraces «nuevo» sin actividad, sin registrar movimientos). Por qué: no alterar inventario levantado ni bloquear el deshacer de la importación.

## Clasificación comercial
- La categoría se calcula al vuelo con `clasificacion_comercial_clientes` sobre `_contratos_validos_comerciales` (la misma base que `metricas_comerciales_2a`); reglas en `_categoria_comercial`; marcas solo vía `marcar_clasificacion_cliente` (historial append-only). Por qué: una sola definición de contrato válido, sin categorías guardadas ni cron.

## Cumpleaños por Kommo (Comercial V3)
- La captura usa solo los campos de Lead 3914877/3914879/3914881 y el bot 209417 vía `kommo-cumpleanos-prueba`; toda respuesta es candidata y se guarda solo con `cumpleanos_solicitud_consumir` (service_role, atómica, nunca sobrescribe); un Lead con bot lanzado no se reutiliza. Por qué: la correlación general no está acreditada y una ejecución antigua no debe etiquetar una solicitud nueva.
- `kommo-cumpleanos-auto`: QA exacto u operativo con corte y plantilla 145931/fuente 31554; `cumpleanos_solicitud_autorizar_bot` revalida consentimiento V5 del teléfono, BAJA, OMITIR (salvo nuevo consentimiento), control y scheduler antes del único POST; fecha requiere admin. Por qué: evitar duplicados y envíos no autorizados.

## Promociones (Comercial V4)
- La elegibilidad y el descuento se calculan solo en `src/lib/comercial/promociones.ts`; la futura RPC de contrato debe replicar esas reglas y consumir el beneficio en la misma transacción. `promocion_usos` no se escribe desde el navegador. Por qué: evitar doble uso y cálculo solo en frontend.
- V4: solo contratos con promoción usan la RPC (`usarCreacionTransaccional`). Por qué: no alterar contratos sin beneficio.
- Con promoción, el contrato se crea solo vía la RPC `crear_contrato_transaccional` (filas, pagos y beneficio en una transacción, idempotente por clave); el PDF imprime los importes guardados. Por qué: sin usos duplicados ni contratos a medias.
- La elegibilidad que muestra el asistente sale solo de la RPC `elegibilidad_promociones_cliente` (mismas reglas que `crear_contrato_transaccional`, sin devolver la categoría); no se evalúa en el navegador. Por qué: el navegador no conoce la clasificación y mostraba «Segmento no elegible».

- V5 telephone identity uses private canonical SQL helpers derived from the installed libphonenumber-js/min plans and Peru mobile rules; normalize both comparison operands and new snapshots, and use the V5 frontend wrapper for projections, without rewriting customer/history rows. Why: historical formats must not bypass identity, duplicate or BAJA safeguards.

- «Cumpleaños pendientes» tab: read-only plus existing `confirmar` action; no launch/resend. Why: reuse server checks, never send.
