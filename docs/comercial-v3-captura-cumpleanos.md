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

## QA controlado desde Alquileres y Contratos — procedimiento exacto (preparado 10/12/2026, sin ejecutar)

Ajustes técnicos aplicados (función sigue APAGADA, sin cron):
- **Revalidación del alcance QA antes del lanzamiento:** tras preparar el Lead se relee `kommo_cumpleanos_automatica`; si se apagó, el contacto salió de `contactos_qa` o el corte quedó después de la devolución ⇒ `cancelada` (`alcance_qa_revocado`) sin lanzar el bot.
- **Progreso de la cola:** una devolución que no puede generar solicitud por un motivo propio (`cumpleanos_existente`, `ya_generada`, `contrato_anulado`, `lead_contrato_ambiguo`, `cliente_sin_contacto_kommo`…) se salta y se informa en `omitidas`; ya no bloquea a las siguientes. Errores de base de datos siguen deteniendo la ejecución.

### 1. Condiciones de los datos de prueba
- **Cliente:** ficha QA activa (p. ej. ALEXIS CASAS QA BALTREK, contacto 77698459), **sin cumpleaños**, sin solicitud abierta, teléfono de la ficha = teléfono del contacto en Kommo (E.164).
- **Contrato:** **nuevo**, solo para QA (la cola admite una devolución por número de contrato), no anulado, todas sus prendas con el mismo `kommo_lead_id`.
- **Lead:** **nunca usado** en solicitudes (63358519 queda bloqueado), único Lead del contrato, contacto principal = 77698459, en una etapa de origen autorizada por `kommo_devolucion_automatica.source_stage_ids`, conversación de WhatsApp abierta (ventana 24 h).

### 2. Que solo la devolución QA llegue a `etapa_confirmada`
1. Comprobar que no hay devoluciones reales en curso; anotar la hora `T0` (ISO con zona).
2. Fijar `kommo_devolucion_automatica.cutoff = T0` (las 24 pendientes históricas tienen recepción ≤ 07/12 y quedan fuera) y `habilitado: true`; **`kommo_devolucion_scheduler` sigue en `habilitado: false`** (el cron `kommo-retry-queue` no procesa devoluciones).
3. Registrar en Alquileres la recepción final con inspección del contrato QA.
4. Consulta previa: `select id,numero_contrato,estado from kommo_devolucion_outbox where recepcion_final_at >= T0` ⇒ **exactamente una fila, la QA**. Si aparece otra, detenerse.
5. Invocar manualmente `kommo-process-devoluciones` como administrador **una vez**; repetir la consulta: la fila QA en `etapa_confirmada`.
   ⚠ Este paso mueve el Lead a la etapa de devolución y marca la casilla de agradecimiento: si Kommo tiene un disparador de agradecimiento, llegará ese mensaje además del de cumpleaños.
6. Volver a `kommo_devolucion_automatica.habilitado: false`.

### 3. Procesamiento manual de `kommo-cumpleanos-auto`
1. Guardar el control: `{ "habilitado": true, "inicio_at": T0, "actor_id": <admin>, "contactos_qa": [77698459], "registro_automatico": false, "vigencia_horas": 48 }`.
2. Invocar la función como administrador (POST): esperado `nueva: "bot_lanzado"`. Verificar WhatsApp en A19145.
3. Responder `DD/MM`; invocar de nuevo: `respuesta: "candidata"` (nunca `registrada`, porque `registro_automatico=false`).
4. En `/cumpleanos-prueba` revisar y **Confirmar** la solicitud.
5. Casos adicionales (cada uno con contrato y Lead nuevos): `OMITIR` ⇒ `omitida`; `31/04` ⇒ `rechazada`; sin respuesta ⇒ `vencida`; cliente con cumpleaños ⇒ aparece en `omitidas` con `cumpleanos_existente`.

### 4. Comprobar el origen
En **Clientes comercial**, buscar el documento de la ficha QA y abrir la ficha: el cumpleaños muestra el origen **«Capturado mediante WhatsApp»** (`cliente_cumpleanos.origen = whatsapp`, con `solicitud_id`).

### 5. Desactivación al terminar
`kommo_cumpleanos_automatica` ⇒ `{"habilitado": false}`; confirmar `kommo_devolucion_automatica.habilitado=false` y scheduler `false`; invocar la función: debe responder `activo:false`; cancelar en `/cumpleanos-prueba` cualquier solicitud QA abierta. Historial intacto.

### Agradecimiento del Salesbot 209417 (propuesta, no aplicada)
Mantener `send_external_message` (`recipient.type: main_contact`, `way_of_communication: last_active`, `channels: []`). Tras guardar la respuesta y el acuse, ramificar:
- **Fecha con forma DD/MM válida (1–31 / 1–12):** «¡Muchas gracias por compartirlo con nosotros! 🥳 Esperamos verte pronto en Disfraces Julissa. 🎭✨». No afirma registro: Lovable confirma después.
- **OMITIR:** «Entendido, no te preocupes. Esperamos verte pronto en Disfraces Julissa. 🎭✨».
- **Cualquier otra respuesta:** «Gracias. No pudimos reconocer la fecha; un asesor la revisará. 🎭». Sin reintentos automáticos.
La validación definitiva (p. ej. 31/04, 29/02) sigue en Lovable; el bot solo distingue la forma. Ningún mensaje dice «registrado».

## Cierre técnico 10/12/2026 (QA funcional pospuesto)

### Implementado
- Registro sin intervención **deshabilitado en código** (`PROCEDENCIA_MENSAJE_VERIFICABLE=false`): toda fecha válida queda `respuesta_candidata` y la confirma un administrador en /cumpleanos-prueba. Dos lecturas iguales del campo temporal ya no cuentan como prueba de procedencia.
- `destinoRespuestaAuto`: mapeo único respuesta → estado (fecha → candidata, OMITIR → omitida, vencida → vencida, terminal → rechazada, resto → espera).
- Se mantienen: corte explícito (sin históricas), lista QA, revalidación de alcance antes del lanzamiento, cola que salta omitibles, `lead_reutilizado`, lanzamiento incierto sin relanzar, consumo atómico sin sobrescritura.

### Comprobado por simulación (datos sintéticos, `src/test/cumpleanos*V3.test.ts`, 51 pruebas)
29/02, 31/04, 13/13, OMITIR, vacía, duplicada, vencida/tardía, edición entre lecturas y posterior a la candidata, UUID incorrecto, acuse anterior, contacto/ficha inconsistente, destinatario distinto, histórica antes del corte, cumpleaños previo de admin, idempotencia por devolución, control fuera de rango.
Concurrencia: garantizada en base de datos (verificado por lectura): índices únicos parciales de una abierta por cliente y por Lead, único por `outbox_id`, advisory locks en `cumpleanos_solicitud_crear` y transiciones CAS (`p_desde`); dos ejecuciones simultáneas no pueden lanzar dos veces ni consumir dos veces.

### Limitaciones de Kommo
- `GET /api/v4/events` (`incoming_chat_message`) solo devuelve `id`, `origin` y `talk_id` del mensaje: sin texto, sin autor verificable y sin marca de edición. El texto exige la API de Chats con el secreto del canal (no disponible). **No es posible detectar mensajes editados**; alternativa segura: revisión administrativa de toda candidata.
- No se puede consultar si hay una ejecución de Salesbot activa (motivo de `lead_reutilizado`).

### Mensajes de agradecimiento del Salesbot
Compatibles si el bot solo reconoce formato: DD/MM (agradecer sin decir «registrado»), OMITIR, y «no reconocido» sin reintentos. La validez real (31/04, 29/02) la decide Lovable. Comprobación sin contratos: en /cumpleanos-prueba con la ficha QA y un Lead QA nuevo, responder `15/08`, `OMITIR` y `hola` en tres Leads distintos y verificar el mensaje recibido y el estado (candidata / omitida / rechazada). JSON definitivo: pendiente de acreditar por Baltrek; conservar `send_external_message` y campos 3914877/3914879/3914881.

### Fuera de la ventana de 24 h — plantilla (propuesta, no creada)
- Texto: «Hola {{1}}, gracias por confiar en Disfraces Julissa 🎭. ¿Nos compartes el día y mes de tu cumpleaños (DD/MM) para tenerte presente? Si prefieres no hacerlo, responde OMITIR.»
- Categoría a solicitar: **Marketing** (Meta suele reclasificar como marketing la captura de datos para fidelización; no presentarla como Utility).
- Procedimiento: Kommo → Ajustes → Canales → WhatsApp → Plantillas → crear, idioma es, variable {{1}} = nombre; enviar a Meta; esperar estado «Aprobada».
- Salesbot: si la ventana está cerrada, paso «enviar plantilla» con la plantilla aprobada; luego el mismo flujo de captura.
- Errores: plantilla no aprobada/rechazada o cliente sin consentimiento promocional → no enviar, solicitud `cancelada` con motivo; nunca reintento automático.

### Riesgos pendientes
Procedencia del mensaje no verificable; JSON del Salesbot sin acreditar; plantilla sin aprobar; borrado definitivo de cliente elimina su historial.

### Activación (cuando se autorice)
1. Corte `inicio_at` = momento de activación. 2. Lista QA de contactos Baltrek. 3. `registro_automatico` sin efecto mientras la procedencia no sea verificable. 4. Sin cron hasta certificar el QA funcional. 5. Apagado: `habilitado=false` y comprobar `activo:false`.

### Checklist del QA funcional pospuesto
- [ ] Contrato y Lead QA nuevos de la ficha QA; devolución tras el corte.
- [ ] Solo esa devolución en `etapa_confirmada` desde T0.
- [ ] `bot_lanzado`, mensaje recibido en el teléfono autorizado.
- [ ] Fecha → candidata → confirmación admin → «Capturado mediante WhatsApp».
- [ ] OMITIR, 31/04, sin respuesta hasta vencer, cliente con cumpleaños previo.
- [ ] Apagado final verificado.
