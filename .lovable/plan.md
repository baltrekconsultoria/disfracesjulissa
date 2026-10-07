# Auditoría y plan: Kommo ↔ Disfraces Julissa ↔ WhatsApp

## 1. Estado actual (verificado hoy)

| Tramo | Estado real |
|---|---|
| Lovable → Kommo (contrato PDF, URL pública, etapa) | En producción. 183 envíos OK, 51 en error, cron `kommo-retry-queue` cada 15 min activo |
| Errores de envío | 40 = "409 Files API" (reintentables, se acumulan), 6 = celular no peruano válido (no reintentables), 5 = file_uuid no resuelto |
| Validación de Lead existente (`kommo-validate-lead`) | En producción; el operador sigue tecleando el Lead ID a mano |
| Kommo → Lovable (webhook `kommo-inbound`) | Código listo pero **apagado**: faltan los secretos `KOMMO_WEBHOOK_SECRET`, `KOMMO_STAGE_DATOS_CLIENTE_ID` y todos los `KOMMO_FIELD_*` (DNI, dirección, fechas, SKU, a cuenta, medio de pago). 0 eventos, 0 prereservas |
| Procesamiento de eventos (`kommo-process-inbound`) | Solo se ejecuta a mano desde la bandeja (exige sesión); **no tiene cron**, así que aunque llegaran eventos no se procesarían solos |
| Emparejamiento de cliente en prereserva | `cliente_id`/`cliente_match_origen` existen en la tabla pero el procesador **no los rellena**; el operador elige el cliente |
| Clientes con contacto Kommo | 94 de 113 activos. Contratos con Lead: 121 de 434 |
| WhatsApp | No hay envío directo. Salesbot de Kommo (apagado) lee los campos URL/evento que Lovable ya escribe. No hay plantillas Meta |

Ya hecho y que NO se duplica: cola con idempotencia y checkpoints de archivos, deduplicación de eventos (`dedupe_key`, advisory locks), `decidirOrden`, conversión por RPC `convert_kommo_prereserva`, validación de Lead/contacto principal fail-closed, conflicto cliente↔contacto en el wizard, URL pública del contrato.

## 2. Cambios propuestos (mínimos, por fases)

### Fase A — Lead automático en el wizard (sin Kommo externo)
- Al elegir un cliente que ya tiene `kommo_contact_id`, la app consulta (solo lectura) los leads abiertos de ese contacto en el pipeline configurado.
- Exactamente 1 lead abierto → se propone ya verificado ("Lead 6xxxx detectado"), el operador solo confirma. 0 → flujo actual (crear). Más de 1 → lista para elegir, nunca se elige solo.
- Implementación: nueva acción solo lectura en `kommo-validate-lead` (`{contact_id}` → leads abiertos), reutilizando `lead-vinculo.ts`. Sin cambios de base de datos.

### Fase B — Emparejamiento automático en prereservas
- En `kommo-process-inbound`, rellenar `cliente_id` con orden estricto: 1) `clientes.kommo_contact_id` = contacto principal; 2) documento exacto; 3) teléfono exacto (`phoneVariants`). Solo si hay **un único** candidato; si hay varios o discrepan nombre/documento → `requiere_revision` con motivo.
- Guardar `cliente_match_origen` (`contacto`/`documento`/`telefono`/`ninguno`). Nunca crear clientes ni contactos aquí.
- Bandeja: mostrar el origen del emparejamiento y permitir cambiarlo.

### Fase C — Procesamiento automático de eventos
- Permitir que `kommo-process-inbound` también acepte la llamada interna del cron (mismo patrón y token de Vault que `kommo-retry-queue`), manteniendo el acceso manual con permiso.
- Nuevo cron cada 5 min, **creado desactivado**; se activa solo cuando se configure el webhook en Kommo.

### Fase D — Diagnóstico y reintentos
- Clasificar el "409 Files API": si el archivo ya existe en el Lead, cerrar el envío como enviado (usando `leadHasFile`/checkpoint ya existentes) en lugar de reintentar indefinidamente.
- Panel de errores en Alquileres agrupado por causa con acción sugerida (corregir celular, reintentar, revisar Lead).
- No se reactivan errores históricos automáticamente; reintento solo bajo acción explícita.

### Fase E — Preparación para plantillas WhatsApp (solo arquitectura)
- Mantener a Kommo como único emisor: Lovable sigue escribiendo URL + evento; las plantillas aprobadas se disparan desde el Salesbot/Kommo.
- Documentar en `AGENTS.md` el contrato de campos (URL, evento, etapa) para que el Salesbot pueda usar plantilla cuando el canal oficial lo permita. Sin conector WhatsApp ni envío desde Lovable.

## 3. Requiere configuración externa (no se resuelve con código)
- En Kommo: crear el webhook hacia `kommo-inbound` con token, definir la etapa "Datos del cliente" y los campos personalizados (DNI, dirección, fechas, SKU, a cuenta, medio de pago).
- Darnos esos IDs como secretos: `KOMMO_WEBHOOK_SECRET`, `KOMMO_STAGE_DATOS_CLIENTE_ID`, `KOMMO_FIELD_*`.
- Activar el Salesbot y tener canal WhatsApp oficial (API de WhatsApp Business) con plantillas aprobadas por Meta para iniciar conversaciones fuera de 24 h.

## 4. Pruebas
- Unitarias: selector de lead (0/1/varios, otro pipeline, cerrado); emparejamiento (contacto, documento, teléfono, empate, discrepancia); 409 con archivo ya adjunto vs no adjunto; autorización del cron en process-inbound.
- Suite completa, typecheck, build y comprobación Deno.
- Llamadas solo lectura a `kommo-validate-lead` con el Lead QA 62104171 / contacto 76347599.
- Navegador con sesión (usuario QA con DNI/contraseña como secretos): wizard detecta lead, bandeja muestra emparejamiento. Capturas por paso y lista explícita de lo no probado.

## 5. No se toca
- Orden de mutaciones del envío (PDF → URL → checkbox → verificación → etapa), cola y checkpoints.
- RPC `convert_kommo_prereserva`, ACL y migraciones F2.1.
- Secretos existentes, Salesbots, webhook, etapas de Kommo, histórico de errores y backlog.
- Sin despliegues ni publicación hasta tu autorización explícita por fase.

## Detalle técnico
- Leads abiertos del contacto: `GET /api/v4/contacts/{id}?with=leads` + `GET /api/v4/leads?filter[id][]=…` filtrando pipeline y `closed_at` nulo.
- Emparejamiento: helper puro nuevo en `_shared/inbound.ts` (`emparejarCliente`) con tests Deno.
- Cron: `net.http_post` con cabecera leída de `vault.decrypted_secrets`, `active=false` inicial.
- 409: reutilizar `classifyLegacyCheckpoint` + `leadHasFile` antes de reprogramar.
