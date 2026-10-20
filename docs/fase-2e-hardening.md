# Fase 2E — Hardening definitivo Kommo / presencial (sin despliegue)

Estado: implementado localmente y probado con simulaciones. Nada desplegado ni publicado.
KOMMO_FIELD_CONTRATO sigue AUSENTE; inbound automático OFF; sin scheduler inbound.

## Piezas
- `_shared/kommo.ts`: lector por modo (2D-10 intacto); `getLeadsDeContacto` = relación oficial `contacts/{id}?with=leads`
  + lote `leads?filter[id][]&with=contacts`, descarta IDs no pedidos y falla cerrado si la relación inversa excluye al Contacto;
  `getContactLeadsPaginated` delega en la misma definición; `mainContactDecision` (principal único / único / ambiguo);
  registro `kommo_call` (método, endpoint lógico, status, content-type, modo, ms, resultado, request id; sin token/PII/query).
- `_shared/lead-cas.ts`: `persistLeadIdCas` (todas las filas del contrato) y `reconciliarLeadConocido` (cola ↔ alquileres).
- `_shared/crm-claim.ts`: claims con owner/generation/expires_at/phase, takeover CAS solo de pre_remote expirado, fencing en markRemoteEffect.
- `_shared/envio-cola.ts`: claim con token/generación + CAS sobre `ultimo_intento_at`; `assertWorkerVigente` antes de CRM, URL/evento, etapa y cierre;
  rescate por fila con nueva generación; checkpoints `file_linked, note_attachment, note_summary, event_prepared, stage_updated, complete`;
  `respuesta.crm_creacion` (no_requerida/confirmada/incierta/no_confirmada) y `respuesta.error_code`.
- `kommo-send-contrato`: `modo: 'manual_controlado'` para un único `envio_id`.
- `kommo-process-inbound`: contacto ambiguo → `faltantes` incluye `contacto_principal_ambiguo` (no se activa).
- `_shared/error-codes.ts`, `_shared/build-info.ts`, `scripts/stamp-build.mjs`.

## Limitaciones conocidas
- La adquisición de las dos claves de claim es ordenada con rollback, no una transacción única (requeriría RPC/migración).
- Con KOMMO_FIELD_CONTRATO ausente, la detección de referencia distinta en Leads preexistentes no puede ejecutarse.
- Los marcadores de worker/checkpoints viven en `kommo_envios.respuesta` (sin cambio de esquema).

## Deuda separada
- Salesbot reescribe CONTRATO_RESERVA_URL / CONTRATO_ENTREGA_URL a «http://...» y llena 3898049 «Entró al Salesbot».
  Mensajes confirmados con enlace correcto; revisar la automatización. No bloquea el backend.
