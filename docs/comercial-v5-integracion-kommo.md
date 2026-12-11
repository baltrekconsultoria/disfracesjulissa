# Comercial V5 — Integración de campañas con Kommo/WhatsApp (preparada, sin envíos)

Estado: **código y SQL preparados, NO aplicados ni desplegados**. Sin migración productiva, sin función desplegada, sin cron, sin mensajes, sin Leads ni etapas modificadas.

## 1. Auditoría de Kommo (solo lectura, 11/12/2026)
| Consulta | Resultado | Conclusión |
|---|---|---|
| `GET /api/v4/bots` | 200 | Salesbots listables; solo `settings.active`. |
| `GET /api/v4/sources` | 204 | Solo fuentes de la propia integración; no sirve para el canal. |
| `GET /api/v4/talks` | 200 | Canal WABA `source_id` **31554**; `is_read` refleja al operador, no al cliente. |
| `GET /api/v4/chats/templates` + `/{id}?with=reviews` | 200 | 10 plantillas; aprobación legible por canal. |
| `GET /api/v4/events?filter[type]=outgoing_chat_message` | 200 | Solo `id`, `origin`, `talk_id`; **sin estado de entrega, lectura ni error**. |

Plantillas WABA (canal 31554): aprobadas `ENVIO_CONTRATO_SALIDA_INMEDIATA` (138035, UTILITY), 138037 y 138039 (UTILITY), `ENVIO_CONTRATO_RESERVA` (138095, MARKETING), «Gracias por elegirnos» (141989, MARKETING). Sin revisión: 105847, 106015, 128489. **No existe una plantilla promocional de campaña**; ninguna existente debe reutilizarse para promociones.

Mecanismo soportado: `POST /api/v2/salesbot/run` con `entity_type: 1` (contacto) → no crea Leads ni cambia etapas. Respuesta asíncrona 202 sin seguimiento de ejecución. El paso «enviar mensaje» con `last_active` **no garantiza** el canal: el Salesbot de campaña debe usar el paso de **plantilla WABA aprobada** del canal 31554. No se usa la API de Meta, Make ni infraestructura paralela.

Limitaciones verificadas: (a) 202 = tarea aceptada, nunca entrega; (b) **entrega acreditada no es obtenible** por API (`ENTREGA_VERIFICABLE = false`); (c) no hay consulta de ejecuciones del bot ni acuse de parada; (d) un mensaje aceptado no puede cancelarse desde Lovable.

## 2. Modelo de procesamiento (`docs/comercial-v5/sql/02_campanas_ejecucion.sql`)
```text
borrador → en_revision → (preparar audiencia) → aprobada → programada → en_ejecucion ⇄ pausada → finalizada
   ↑ edición de contenido vuelve a borrador (nueva revisión; aprobación anterior inválida)      ↘ cancelada → archivada
```
- `campana_aprobaciones` (inmutable): revisión, huella de contenido, huella de audiencia, plantilla y su huella, promoción y versión. `_v5_aprobacion_vigente` recompara huellas.
- `campana_destinatarios` (privada, sin acceso desde el navegador): campaña, revisión, aprobación, cliente, contacto Kommo, teléfono, consentimiento, `idempotencia` única, estado (`pendiente, procesando, solicitud_aceptada, entrega_acreditada, error_definitivo, incierto, excluido, cancelado`), motivo, fechas y resultado. Únicos por cliente, contacto y teléfono por revisión.
- Elegibilidad individual `_v5_motivo_destinatario`: cliente activo, contacto Kommo, teléfono E.164 coincidente y no compartido, contacto no compartido, último consentimiento otorgado al mismo número y sin revocar, clasificación V2 vigente no excluida/revisión y segmento. Se reevalúa al preparar, al reclamar y justo antes del envío.
- `reclamar_destinatarios_v5` (solo service_role): `FOR UPDATE SKIP LOCKED`, lote ≤50, transacción corta; nunca reclama si la campaña no está en ejecución, sin aprobación vigente o sin el interruptor `campanas_envio_habilitado` (inexistente en producción).
- `confirmar_antes_de_envio_v5` → llamada a Kommo **fuera de transacción** → `registrar_resultado_v5` (cercado por token). Tras marcar «solicitado», cualquier fallo queda **incierto** y no se reintenta.
- Pausa/cancelación: dejan de reclamar; la confirmación previa devuelve a pendiente (pausa) o cancela (cancelación); lo ya aceptado por Kommo se conserva como evidencia.
- Aprobación exige plantilla, destinatarios habilitados y promoción activa, vigente y en la versión guardada.

Adaptador: `supabase/functions/_shared/campana-kommo.ts` (`ENVIO_CAMPANAS_HABILITADO = false`, clasificación de respuestas, validación de plantilla por canal/idioma/categoría/variables/texto). No hay función que lo invoque.

## 3. Pruebas
- PostgreSQL 16 aislado (`scripts/v5-pg-test/run.sh`): **69 comprobaciones** (33 previas + 36 nuevas): idempotencia, dos procesadores simultáneos disjuntos, revocación antes del envío, cambio de teléfono, contacto ausente/compartido, promoción inactiva/vencida/modificada, plantilla obligatoria, pausa y cancelación antes de la llamada, 202 = aceptada, resultado no reescribible, timeout → incierto sin reclamo, permisos y cola privada.
- Deno `tests/campana-kommo`: 9 pruebas (202, errores definitivos, timeout/red/5xx inciertos, 429, plantilla no aprobada/otro canal/idioma/categoría/variables/texto, adaptador sin llamadas).
- Vitest: 1012/1012 (incluye `campanasEjecucionV5.test.ts`).

## 4. Configuración pendiente en Kommo (propuesta, no creada)
1. Plantilla WABA MARKETING `es` para el canal 31554, texto aprobado por el administrador, variable solo `{{contact.name}}`, sin promoción hasta que el registro transaccional V4 y la promoción estén activos.
2. Salesbot «DJ - Campaña V5» sin disparadores: único paso «Enviar plantilla» (la anterior) al contacto principal; sin escribir campos, sin Leads ni etapas.
3. Autorización aparte para: migración `02`, función de procesamiento manual (sin cron) y clave `campanas_envio_habilitado`.

## 5. QA con contactos autorizados de Baltrek (tras autorización)
1. Registrar consentimiento con evidencia solo para los contactos QA autorizados.
2. Crear campaña con segmento restringido; pasar a revisión; preparar audiencia con solo esos clientes; comprobar exclusiones.
3. Aprobar con la plantilla nueva; programar; activar el interruptor solo durante la ventana QA; procesar manualmente un lote de 1.
4. Verificar en Kommo la recepción en el teléfono QA; en Lovable debe figurar «solicitud aceptada», nunca «entregada».
5. Pausar/cancelar y comprobar que no se reclaman más; apagar el interruptor.
