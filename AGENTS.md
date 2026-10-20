# AGENTS.md — reglas técnicas

## Integración Kommo / WhatsApp
- Resolve presencial contact identities through the shared read-only contact resolver using complete pagination and exact normalized document/phone comparisons; reuse known IDs without fallback and defer CRM creation to contract sending. Why: ambiguity must never create or choose another identity.
- Keep multiple-open-lead selection mandatory in wizard submission and recheck open leads before outbound creation; persist resolved contacts with authenticated compare-and-set updates. Why: local mode, stale responses and retries must not bypass identity safeguards.
- Share Contact-ID compare-and-set between wizard and outbound, validate API response shapes, and preserve typed retryable read failures. Why: malformed responses and concurrent writes must not become new identities.
- Serialize CRM resolution using service-only persistent client/contract claim keys in app_internal_config; release only by owner and retain after uncertain creation or remote creation followed by failed persistence, without automatic expiry. Why: short DB transactions and per-delivery claims cannot protect remote creation windows; operator reconciliation trades availability for duplicate prevention.
- Block new Lead creation until the existing contractual correlation mapping is verified and approved; do not identify uncertain Lead creation by name or the sole open Lead. Why: remote exactly-once recovery requires a proven deterministic reference.
- Kommo (Salesbot o plantilla aprobada) es el ÚNICO emisor de WhatsApp; Lovable nunca envía mensajes. Por qué: un solo canal auditable y sin duplicados.
- Contrato de campos para Salesbot/plantilla: Lovable escribe en el Lead la URL pública del contrato (`https://<dominio>/contrato/<kommo_envios.id>`), el campo de evento (ACEPTADO/RECIBI) y, como última mutación, la etapa configurada (`KOMMO_STAGE_ACEPTADO_ID` / `KOMMO_STAGE_ENTREGADO_ID`). Una plantilla debe dispararse por cambio de etapa y usar la URL como variable `{{1}}`. Por qué: la etapa solo cambia cuando PDF, URL y verificación ya son correctos.
- El adjunto del PDF al Lead es idempotente (`adjuntarIdempotente`): se verifica con GET antes y después; un 409 con el archivo ya adjunto es éxito. Por qué: evitar reintentos infinitos y duplicados.
- Un Lead se autodetecta desde el `kommo_contact_id` del cliente solo si hay exactamente 1 Lead abierto en el embudo configurado; con varios decide el operador. Por qué: nunca elegir identidad CRM de forma arbitraria.
- El emparejamiento prereserva → cliente usa contacto → documento → teléfono exactos y solo acepta un candidato inequívoco; nunca crea ni fusiona clientes. Por qué: evitar contratos a nombre equivocado.
- El alta automática de clientes desde inbound pasa solo por la RPC `kommo_alta_cliente_inbound` (lock por `kommo_contact_id` + relectura), exige contacto y nombre del contacto, no escribe `clientes.kommo_lead_id` y se activa con la variable servidor `KOMMO_INBOUND_ALTA_AUTOMATICA` (apagada por defecto). Por qué: máximo un cliente por contacto sin índice UNIQUE mientras existan duplicados históricos.
- `convert_kommo_prereserva` usa exactamente `kommo_prereservas.cliente_id` si existe y, si no, solo una coincidencia inequívoca; nunca `LIMIT 1`. Por qué: no sustituir en silencio la identidad ya determinada.
- Las tareas programadas de Kommo se autentican con el token interno `kommo_cron_token` (cabecera `x-cron-token`). Por qué: un solo secreto interno rotable.
- `kommo-process-inbound` solo se ejecuta manualmente con sesión y permiso; no se programa hasta que el webhook y los campos de Kommo estén configurados. Por qué: no ejecutar trabajo sin origen de datos.

## Precios
- Los ajustes masivos de precio solo pasan por las RPC `aplicar_ajuste_precio` / `revertir_ajuste_precio`, que guardan lote y detalle antes→después. Por qué: trazabilidad y deshacer exacto sin pisar cambios posteriores.
