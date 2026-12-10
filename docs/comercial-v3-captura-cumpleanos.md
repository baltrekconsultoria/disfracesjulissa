# Comercial V3 — Captura de cumpleaños por Kommo (prueba controlada)

Estado: **implementado, sin ejecutar**. Sin cron, sin disparadores, sin envíos. Solo un administrador puede avanzar cada paso desde `/cumpleanos-prueba`.

## Identificadores verificados (lectura Kommo, 10/12/2026)
- Salesbot «DJ - Captura de cumpleaños V3»: **209417** (`GET /api/v4/bots`). Kommo lo informa `active: true`; no tiene disparadores según Baltrek.
- Campos de **Lead** (tipo texto): 3914877 «DJ · Cumpleaños solicitud», 3914879 «DJ · Cumpleaños respuesta», 3914881 «DJ · Cumpleaños solicitud respondida».
- Los campos equivalentes de Contactos (3915781/83/85) **no** se usan.
- Lanzamiento: `POST /api/v4/bots/209417/run` con `{ "entity_id": <lead>, "entity_type": "leads" }`; éxito = 202.

## Correlación (mecanismo verificable)
1. Lovable crea la solicitud (UUID) y, en el Lead, **limpia** 3914879 y 3914881 y escribe el UUID en 3914877; relee y confirma.
2. El bot, **al iniciar y antes de preguntar**, copia 3914877 → 3914881 (acuse).
3. El bot guarda el mensaje recibido en 3914879.
4. Lovable acepta solo si 3914877 = UUID **y** 3914881 = UUID **y** el contacto principal no cambió.
5. **Un Lead en el que ya se lanzó el bot nunca se reutiliza** (la base de datos lo bloquea). Por eso una ejecución antigua no puede existir en el Lead de una solicitud nueva y no puede etiquetar su respuesta con el UUID posterior.
6. Toda respuesta queda como **candidata**; solo se guarda tras «Confirmar» del administrador, que relee Kommo y llama a una operación interna atómica (sin cumpleaños previo → guardar → consumir). Nunca sobrescribe.

Límite conocido: si Kommo permitiera dos ejecuciones simultáneas del mismo bot en un Lead, el punto 5 lo evita solo para ejecuciones lanzadas por Lovable. Por eso la captura automática general **no está acreditada** y no se activa.

## Reutilización del Lead QA 63358519 — NO-GO (10/12/2026)
Se evaluó una excepción exclusiva para este Lead, el contacto 77698459 y el cliente ALEXIS CASAS QA BALTREK. **No se implementó**, porque no puede acreditarse que una ejecución anterior del Salesbot haya terminado:

- `GET /api/v4/bots/209417` solo expone configuración (`settings.active`), no ejecuciones en curso.
- La API pública documenta [lanzamiento](https://developers.kommo.com/reference/launch-a-salesbot) y [parada](https://developers.kommo.com/reference/stop-salesbot) mediante tareas asíncronas con respuesta 202, pero no ofrece una consulta de ejecuciones activas ni un acuse que certifique que la parada terminó.
- Cancelar la solicitud local, limpiar los campos o esperar un tiempo no prueba que el flujo anterior haya terminado. Una ejecución antigua podría copiar el UUID nuevo al acuse o escribir una respuesta, haciendo ambigua la correlación.
- Detener el bot antes de reutilizar tampoco resuelve la garantía: el 202 confirma la creación de la tarea de parada, no su finalización.

Por tanto, `cumpleanos_solicitud_crear` conserva el bloqueo `lead_reutilizado` para cualquier Lead con `bot_iniciado_at`, incluido este Lead de QA. La solicitud anterior permanece cancelada e íntegra; no se eliminaron registros, se modificaron funciones, se lanzó el Salesbot ni se publicó una corrección. La alternativa segura sigue siendo un Lead nuevo de QA vinculado al mismo contacto.

Pruebas de regresión ejecutadas: `src/test/cumpleanosCapturaV3.test.ts`, **14/14 correctas**.

## JSON del Salesbot (formato nativo, revisar en el editor antes de usar)
```json
[
  {
    "question": [
      { "handler": "conditions", "params": { "logic": "and",
        "conditions": [ { "term1": "{{lead.cf.3914877}}", "term2": "", "operation": "=" } ],
        "result": [ { "handler": "exits", "params": { "value": "sin_solicitud" } } ] } },
      { "handler": "action", "params": { "name": "set_custom_fields",
        "params": { "type": 2, "value": "{{lead.cf.3914877}}", "custom_field": 3914881 } } },
      { "handler": "show", "params": { "type": "text",
        "value": "¡Hola! En Disfraces Julissa queremos saludarte en tu cumpleaños 🎉 Respóndenos con tu día y mes (por ejemplo 15/08). Si prefieres no compartirlo, escribe OMITIR." } }
    ],
    "answer": [
      { "handler": "action", "params": { "name": "set_custom_fields",
        "params": { "type": 2, "value": "{{message_text}}", "custom_field": 3914879 } } },
      { "handler": "show", "params": { "type": "text", "value": "¡Gracias! Registramos tu respuesta." } },
      { "handler": "exits", "params": { "value": "fin" } }
    ]
  }
]
```
Antes de ejecutar, verificar en Kommo: (a) que el editor acepta el JSON sin cambios y la acción de campo usa el Lead (type 2); (b) que el canal de salida es WhatsApp del contacto principal del Lead; (c) que no hay `widget_request` (no se usa); (d) que el bot no tiene disparadores; (e) qué hace Kommo si el cliente no responde (debe terminar sin escribir).

## Pasos de la primera prueba (Baltrek)
1. Elegir un cliente de prueba **sin cumpleaños** con un Lead de prueba **nunca usado** para este bot, cuyo contacto principal sea el del cliente y cuyo teléfono sea de Baltrek.
2. `/cumpleanos-prueba` → buscar documento, escribir Lead → **Preparar**. Comprobar en Kommo que 3914877 tiene el UUID y 3914879/3914881 están vacíos.
3. Repetir el ID del Lead, escribir los últimos 3 dígitos del teléfono, marcar la autorización → **Lanzar Salesbot** (solo tras la confirmación escrita de Baltrek).
4. Comprobar que 3914881 = UUID antes de responder.
5. Responder desde el teléfono → **Consultar respuesta en Kommo** → estado `respuesta_candidata` con la fecha.
6. **Confirmar** → el cumpleaños aparece en la ficha del cliente.

## Casos de QA
| Caso | Cómo | Esperado |
|---|---|---|
| 15/08 | responder «15/08» | candidata 15/08 → confirmada |
| 29/02 | responder «29/02» | candidata 29/02 → confirmada |
| 31/04 | responder «31/04» | rechazada `fecha_invalida` |
| OMITIR | responder «OMITIR» | omitida, sin cumpleaños |
| Duplicada | pulsar Confirmar dos veces | segunda: `estado_cambiado`/`ya_consumida` |
| Vencida | preparar con vigencia corta y consultar después | `vencida` |
| UUID incorrecto | cambiar 3914877 a mano tras lanzar | `uuid_incorrecto` |
| Identidad | cambiar el contacto principal del Lead | `identidad_inconsistente` |
| Respuesta antigua | intentar Preparar en un Lead ya usado | `lead_reutilizado` |
| Cumpleaños manual | registrar cumpleaños en la ficha antes de Confirmar | `cumpleanos_existente`, no sobrescribe |

Pruebas automáticas: `src/test/cumpleanosCapturaV3.test.ts` (parseo y correlación).

## No incluido (por decisión)
Disparadores, cron, devoluciones pendientes, Salesbot de agradecimiento, etapas, PR #5, descuentos y campañas.

## QA integral asistido — 10/12/2026 (resultado: satisfactorio)

Evidencias acreditadas por Baltrek en `/cumpleanos-prueba` (sin datos personales):
- Validación de identidad: contacto principal del Lead = contacto de la ficha (un intento con ficha equivocada fue rechazado con `identidad_inconsistente` antes de escribir nada).
- Solicitud UUID generada y escrita en el Lead; protección `lead_reutilizado` activa (Lead ya usado bloqueado).
- Lanzamiento del Salesbot 209417 por API: HTTP 202.
- WhatsApp enviado y recibido (marcado como leído) en el contacto QA autorizado.
- Respuesta capturada en Kommo, consultada y confirmada desde Lovable; cumpleaños visible en la ficha comercial.

Campos de Lead: solicitud 3914877, respuesta 3914879, acuse UUID 3914881.
Envío que funcionó: handler `send_external_message`, `recipient.type: main_contact`, `way_of_communication: last_active`, `channels: []`.

Observación: una respuesta editada en WhatsApp mostró después una fecha distinta de la capturada inicialmente; el administrador corrigió el cumpleaños en la ficha. No hay evidencia de error del parser: el campo de Kommo conserva lo que el bot guardó al recibir el mensaje y una edición posterior no lo actualiza.

## Flujo automático tras devolución (preparado, APAGADO)

Función `kommo-cumpleanos-auto` (token interno `x-cron-token` o administrador). **Sin cron programado** y sin configuración guardada ⇒ responde `activo:false`. Reutiliza la lógica validada (`_shared/cumpleanos-captura.ts`) y las RPC atómicas existentes. Reutiliza la cola `kommo_devolucion_outbox` (estado `etapa_confirmada`) en lugar de un receptor nuevo; el receptor inbound no interviene.

Control privado `app_internal_config` clave `kommo_cumpleanos_automatica` (fail-closed):
```json
{ "habilitado": true, "inicio_at": "<ISO con zona, corte explícito>", "actor_id": "<uuid admin que autoriza>",
  "contactos_qa": [<contactos Kommo autorizados>], "registro_automatico": false, "vigencia_horas": 48 }
```
`contactos_qa` es obligatoria: sin ella no se procesa nada (la operación general exigirá un cambio y autorización aparte). Solo devoluciones con recepción posterior a `inicio_at`; nunca históricas.

Por ejecución: (1) vence solicitudes automáticas caducadas; (2) evalúa una respuesta; (3) crea como máximo una solicitud y lanza el bot una vez.

Creación (`cumpleanos_solicitud_desde_devolucion`, atómica): deriva cliente/contacto/Lead del contrato; exige devolución confirmada, contrato no anulado, Lead único del contrato, cliente activo con contacto, sin cumpleaños, sin solicitud abierta, Lead nunca usado; una sola solicitud por devolución (índice único). Antes de lanzar: contacto principal = ficha y **teléfono del contacto = teléfono de la ficha**; si no, se rechaza sin enviar.

Registro: siempre pasa por `respuesta_candidata`. Solo se registra sin intervención si `registro_automatico=true` **y** UUID+acuse, identidad, destinatario y la misma respuesta en dos lecturas coinciden (el UUID nunca basta solo). Si no, queda para revisión: el administrador la confirma en `/cumpleanos-prueba`. Nunca sobrescribe un cumpleaños existente.

| Excepción | Tratamiento |
|---|---|
| Respuesta inválida (p. ej. 31/04) | `rechazada` (`fecha_invalida`); no se guarda |
| OMITIR | `omitida` |
| Mensaje editado | Si cambia entre lecturas o antes de confirmar ⇒ revisión / `fecha_no_coincide`; el admin puede corregir después (origen «Corregido») |
| Solicitud vencida | `vencida`; no se relanza |
| Respuesta tardía | Se ignora: la solicitud ya está cerrada |
| Lanzamiento incierto | Queda `bot_iniciado`, jamás se relanza; vence sola o la cancela el admin |
| Lead ya usado | `lead_reutilizado`; se mantiene |
| Sin conversación WhatsApp / ventana de 24 h cerrada | La API no permite verificarlo antes de lanzar; el bot no podrá entregar texto libre y la solicitud vencerá. Para estos casos se necesita una **plantilla aprobada de WhatsApp** en el bot; no se envía texto libre fuera de ventana |

Trazabilidad: `cliente_cumpleanos.origen` = Manual / Capturado mediante WhatsApp / Corregido por un administrador (visible en la ficha) y `solicitud_id`. Historial de solicitudes conservado.

Borrado de clientes: las nuevas relaciones usan `ON DELETE SET NULL` (no agravan el riesgo). Riesgo preexistente sin cambio: `cumpleanos_solicitudes.cliente_id` y `cliente_cumpleanos` caen en cascada si `admin-delete-cliente` borra definitivamente un cliente.

### QA controlado propuesto (requiere autorización expresa)
1. Guardar el control con `contactos_qa` = solo contactos Baltrek, `inicio_at` = ahora, `registro_automatico: false`.
2. Registrar una devolución de un contrato QA y esperar a que el proceso de devoluciones la deje en `etapa_confirmada`.
3. Invocar `kommo-cumpleanos-auto` manualmente como administrador: debe responder `nueva: bot_lanzado`; verificar WhatsApp recibido.
4. Responder DD/MM; invocar de nuevo: `respuesta: candidata`; confirmar en `/cumpleanos-prueba`; la ficha muestra «Capturado mediante WhatsApp».
5. Repetir con OMITIR, 31/04, sin responder hasta vencer y con un cliente que ya tiene cumpleaños (no debe crear solicitud).
6. Opcional, con autorización aparte: `registro_automatico: true` y repetir el paso 4 sin confirmación manual.
7. Al terminar, `habilitado: false`.
