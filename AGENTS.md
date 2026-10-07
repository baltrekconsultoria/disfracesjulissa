# AGENTS.md — reglas técnicas

## Integración Kommo / WhatsApp
- Kommo (Salesbot o plantilla aprobada) es el ÚNICO emisor de WhatsApp; Lovable nunca envía mensajes. Por qué: un solo canal auditable y sin duplicados.
- Contrato de campos para Salesbot/plantilla: Lovable escribe en el Lead la URL pública del contrato (`https://<dominio>/contrato/<kommo_envios.id>`), el campo de evento (ACEPTADO/RECIBI) y, como última mutación, la etapa configurada (`KOMMO_STAGE_ACEPTADO_ID` / `KOMMO_STAGE_ENTREGADO_ID`). Una plantilla debe dispararse por cambio de etapa y usar la URL como variable `{{1}}`. Por qué: la etapa solo cambia cuando PDF, URL y verificación ya son correctos.
- El adjunto del PDF al Lead es idempotente (`adjuntarIdempotente`): se verifica con GET antes y después; un 409 con el archivo ya adjunto es éxito. Por qué: evitar reintentos infinitos y duplicados.
- Un Lead se autodetecta desde el `kommo_contact_id` del cliente solo si hay exactamente 1 Lead abierto en el embudo configurado; con varios decide el operador. Por qué: nunca elegir identidad CRM de forma arbitraria.
- El emparejamiento prereserva → cliente usa contacto → documento → teléfono exactos y solo acepta un candidato inequívoco; nunca crea ni fusiona clientes. Por qué: evitar contratos a nombre equivocado.
- Las tareas programadas de Kommo se autentican con el token interno `kommo_cron_token` (cabecera `x-cron-token`); el acceso manual sigue exigiendo sesión y permiso. Por qué: un solo secreto interno rotable.
- El procesador inbound programado se crea desactivado y solo se activa cuando el webhook y los campos de Kommo estén configurados. Por qué: no ejecutar trabajo sin origen de datos.
