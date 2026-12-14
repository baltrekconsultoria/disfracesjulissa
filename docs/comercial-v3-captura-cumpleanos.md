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

## Operación definitiva preparada — 14/12/2026 (cambios locales, NO desplegados)

Estado: **código y SQL preparados; controles productivos ausentes/apagados; sin migración aplicada, funciones desplegadas, contratos/Leads creados, lanzamientos ni mensajes**. Las secciones anteriores conservan la historia; esta sección sustituye el modelo «solo lista de contactos QA» por dos modos explícitos.

### Correcciones implementadas
1. `kommo_cumpleanos_automatica` exige `modo: "qa"` o `modo: "operativo"`. Ausencia, modo desconocido, corte inválido/futuro, vigencia fuera de rango o `registro_automatico: true` ⇒ apagado. QA exige `outbox_qa_id` y exactamente un contacto; operativo no acepta listas/outbox QA.
2. `kommo-process-devoluciones` admite manualmente `{ "outbox_id": "<uuid>" }` solo a administradores. La nueva RPC privada `claim_kommo_devolucion_outbox_exacto` incluye ese ID en el predicado `FOR UPDATE SKIP LOCKED`. En este modo no se ejecuta rescate global y la reconciliación también se filtra por ID. El cron no acepta alcance QA.
3. `cumpleanos_devolucion_siguiente` aplica corte, outbox QA opcional y elegibilidad antes de `LIMIT 1`: excluye históricas, solicitudes ya generadas/abiertas, cumpleaños existente, Lead usado, cliente inactivo/sin contacto y contratos anulados/ambiguos. Ya no se cargan todos los usados ni las primeras 50 filas pueden ocultar las posteriores.
4. Vencimientos y respuestas de QA llevan el mismo `outbox_id`. Operativo revisa las solicitudes automáticas existentes. Toda fecha válida termina en `respuesta_candidata`; se eliminó la rama de consumo automático de cumpleaños.
5. El control se relee antes de preparar campos, antes del fence y después del fence inmediatamente antes del POST. Si la revocación se observa en la última barrera, no se lanza y el fence impide otro intento; no se puede cancelar una operación remota ya en tránsito. La confirmación de etapa revalida control y propiedad del claim, y compensa la casilla si fue preparada. La reconciliación solo toma claims vencidos, con token/generación nuevos. Límite de Kommo: no existe fencing remoto; un PATCH ya enviado puede completarse tarde, por lo que la etapa siempre se confirma por lectura y lo dudoso queda en revisión.
6. Red/timeout, HTTP 408, 429 y 5xx son inciertos: la solicitud queda `bot_iniciado`, sin relanzamiento automático. Un 4xx definitivo se rechaza sin reintento.
7. Las respuestas se revisan en lotes de 20 con cursor persistente `ultima_revision_at`: una sin respuesta o con error de lectura rota al final sin cambiar de estado y no bloquea a las posteriores. Cada barrera compara la configuración recién leída completa con la inicial; cualquier cambio cancela antes del POST. Un 202 seguido de fallo al guardar conserva `bot_iniciado`, nunca se marca como rechazo remoto. La mensajería es fail-closed: QA exige ventana ≤24 h vigente o plantilla; operativo exige plantilla WABA Marketing/es aprobada para fuente 31554, verificada por GET antes del lanzamiento. La vinculación interna del bot sigue requiriendo evidencia visual.
8. No se añadió interfaz: `/cumpleanos-prueba` sigue consultando y confirmando candidatas. SQL preparado byte-exacto en `docs/comercial-v3/sql/01_operacion_definitiva.sql`: añade la columna nullable de cursor y cinco funciones privadas para `service_role`; no modifica filas existentes.

### Configuración QA (preparada; requiere autorización y datos reales)
```json
{
  "habilitado": true,
  "modo": "qa",
  "inicio_at": "<T0 ISO con zona>",
  "actor_id": "<uuid admin>",
  "outbox_qa_id": "<uuid de la única devolución QA>",
  "contactos_qa": [77698459],
  "whatsapp_ventana_hasta": "<fin verificado de la ventana entrante, ≤24 h>",
  "registro_automatico": false,
  "vigencia_horas": 48
}
```
`T0` debe ser posterior a la última de las 25 históricas y anterior a la nueva devolución QA. Como alternativa a `whatsapp_ventana_hasta`, QA acepta `plantilla_waba_id` + `fuente_whatsapp_id: 31554`, nunca ambas formas. Una ventana vencida bloquea nuevas solicitudes/envíos, pero no la captura de respuestas ya iniciadas. El modo QA no selecciona otra devolución aunque use el mismo contacto. El contrato será **nuevo**; el Lead debe ser **nuevo y nunca usado** por el bot 209417 (pendiente de confirmar).

Secuencia mínima tras desplegar y autorizar:
1. Confirmar identidad/teléfono, Lead nuevo, canal y ventana/plantilla WhatsApp. Registrar la devolución nueva desde Alquileres y obtener su `outbox_id`.
2. Fijar el corte de `kommo_devolucion_automatica` en T0, mantener `kommo_devolucion_scheduler.habilitado=false` y llamar una vez como admin a `kommo-process-devoluciones` con `{ "outbox_id": "<uuid QA>" }`. Verificar que solo esa fila pasa a `etapa_confirmada`.
3. Guardar el control QA anterior y llamar una vez como admin a `kommo-cumpleanos-auto`. Esperado: `nueva="bot_lanzado"` solo si todas las barreras y condiciones WhatsApp están acreditadas.
4. Responder desde el teléfono autorizado y llamar de nuevo: fecha válida ⇒ `respuesta="candidata_revision_admin"`; OMITIR/inválida/vencida siguen los estados existentes.
5. Confirmar la fecha en `/cumpleanos-prueba`; comprobar origen «Capturado mediante WhatsApp». No se sobrescribe un cumpleaños existente.
6. Apagar con `"habilitado": false`; verificar `activo:false`, scheduler apagado e históricas intactas. Conservar intentos, incertidumbres e historial.

### Modo operativo permanente (solo después del QA y otra autorización)
```json
{
  "habilitado": true,
  "modo": "operativo",
  "inicio_at": "<momento de activación ISO con zona>",
  "actor_id": "<uuid admin que autoriza>",
  "plantilla_waba_id": "<ID V3 aprobado y configurado visualmente en el bot>",
  "fuente_whatsapp_id": 31554,
  "registro_automatico": false,
  "vigencia_horas": 48
}
```
El corte de activación excluye todas las devoluciones anteriores, incluidas las 25 históricas. La función ya admite token interno `x-cron-token`; la tarea periódica independiente se prepara/activa **solo en esa fase**, con el scheduler de devoluciones correspondiente y límites existentes. Apagado de emergencia: `habilitado=false` en ambos controles operativos y scheduler apagado. Esto impide nuevas autorizaciones, pero no cancela un POST ya aceptado ni detiene una ejecución de Salesbot ya iniciada en Kommo.

### Validación Kommo de solo lectura — 14/12/2026
- `GET /api/v4/bots/209417` ⇒ 200: «DJ - Captura de cumpleaños V3», `settings.active=true`. La API no expone pasos, plantilla interna ni disparadores; `active` no acredita ausencia de disparadores.
- `GET /api/v4/contacts/77698459` ⇒ 200: Alexis Casas QA Baltrek, único teléfono `+51916533047`, coincide con la ficha local activa sin cumpleaños.
- `GET /api/v4/talks/19145` ⇒ 200: `origin="waba"`, fuente **31554**. `updated_at` = 2026-12-10 21:33:06 UTC; al revisar el 14/12 no acredita una ventana de 24 h abierta.
- Decisión del responsable (14/12): el QA usará **ventana abierta por Alexis**, sin plantilla. `whatsapp_ventana_hasta` es una declaración administrativa, no evidencia técnica; debe fijarse ≤24 h después de verificar su mensaje entrante.
- `GET /api/v4/chats/templates?limit=250` ⇒ 200: 11 plantillas; ninguna identificada como captura de cumpleaños V3. No se creó ni modificó ninguna. **Bloqueo previo al envío:** Alexis debe abrir una ventana nueva o debe existir una plantilla V3 aprobada y correctamente configurada en el bot; la aprobación/configuración visual del bot sigue siendo necesaria porque la API no la expone.

### Pruebas de esta preparación
- Vitest específico: **54/54** (modos, corte, identidad, parseo, mensajería e incertidumbre).
- Deno: **29/29** = 17 del procesador + 12 del flujo automático con Kommo simulado. Incluye claim perdido propagado antes del PATCH, reconciliación, cambio de mensajería durante la ejecución, plantilla no aprobada, 202 con fallo de persistencia, 500 sin reintento, ventana vencida que aún captura sin relanzar, y respuestas vacías o Leads con error que no bloquean la siguiente válida.
- PostgreSQL 16 desechable con migraciones reales 0003/0013/0014/0018/0019/0020 y el SQL preparado: **24 comprobaciones, incluidas tres carreras**. Cubre 55 filas usadas, mismo contacto en dos contratos, corte exacto, exclusiones, permisos, recuperación exclusiva, cursor, una sola creación/claim/reconciliación concurrente. La histórica permanece intacta.
- `deno check` de ambas funciones y pruebas: correcto. Ninguna prueba usa clientes, contratos, Leads o credenciales productivas para escribir.

### Despliegue pendiente de autorización
1. Confirmar Lead nuevo y solución de ventana/plantilla; capturar huellas de las 25 históricas y controles apagados.
2. Aplicar exactamente `docs/comercial-v3/sql/01_operacion_definitiva.sql` mediante el migrador gestionado; verificar funciones/ACL y cero cambios en filas históricas.
3. Sellar el build y desplegar `kommo-process-devoluciones` y `kommo-cumpleanos-auto`, en ese orden de dependencia después de la migración. No publicar frontend: no cambió.
4. Verificar admin/no autorizado, OFF, diagnósticos y ausencia de cron V3. Recién entonces ejecutar el QA autorizado y apagar.
5. Con QA satisfactorio, solicitar autorización separada para programación y `modo="operativo"` permanente.

## Despliegue V3 apagado y preflight QA — 14/12/2026 19:51 UTC

Autorización: aplicar el SQL previamente probado y desplegar, sin ejecutar Salesbots ni enviar mensajes. El responsable confirmó respaldo de hoy «hace 1 hora» a las 19:49 UTC (aproximadamente 18:49 UTC; hora exacta e inventario no consultables por herramientas). No se ejecutó restauración ni exportación.

- Historial gestionado consistente: 35 entradas antes. SQL preparado aplicado byte-exacto como `0035_comercial_v3_operacion_definitiva.sql`. Columna nullable `ultima_revision_at` y cinco funciones verificadas: SECURITY DEFINER, ejecución solo service_role, denegada a anon/authenticated.
- Desplegadas en orden: `kommo-process-devoluciones` y `kommo-cumpleanos-auto`. Ambas registran boot efectivo `ba7febbc3303`, sello `2026-12-14T19:50:31Z`. Diagnóstico administrativo del procesador coincide.
- Llamadas administrativas con controles apagados: cumpleaños 200 `activo:false`; devoluciones 200 `enabled:false,processed:0`. JWT inválido: 401 en ambas. No se cambiaron controles ni se ejecutaron RPC de procesamiento/creación ni llamadas remotas de escritura.
- Las 25 históricas anteriores al 14/12 conservan huella íntegra antes/después `91c58d26e2fcfebb98ea70f1147f18ba`, cero intentos. Última histórica: 12/12 16:48:51.242 UTC. La cola actual tiene **27**, no 25: dos devoluciones nuevas ajenas a QA (000903 y 000904) siguen pendientes/0. El futuro QA debe seleccionar UUID exacto, nunca «la única nueva después del corte».
- Cuatro solicitudes conservan huella `cdc7b9148f2af0df1b9e17e04d791525` (excluyendo nueva columna null), tres cumpleaños `c9e3897e0eb0c280643df4631cb75174`. Sin nuevas solicitudes ni contratos QA; Lead 66146041 sin uso local.
- Controles de cumpleaños ausente, devolución y scheduler false; solo cron preexistente `kommo-retry-queue` activo, sin modificarlo. No se publicó: no hay cambio de interfaz necesario para este despliegue. No se desplegaron consumidores V1/V2/V4/V5.

### Identidad y conversación
Ficha activa `042cf84e-6181-42db-b940-5ca8c2ef2f07`, ALEXIS CASAS QA BALTREK, documento 005810959, teléfono +51916533047, contacto 77698459, sin cumpleaños. Validación administrativa real del Lead 66146041 devuelve success/valid true y el mismo contacto/teléfono. GET Lead: contacto principal 77698459, etiqueta QA BALTREK, sin campos personalizados; etapa 95129483 «1. Contacto inicial (ChatBot)» en el embudo correcto. `clientes.kommo_lead_id` permanece NULL: no se sustituye por una vinculación contractual.

GET talk 19145: WABA fuente 31554 y contacto 77698459 correctos, pero entidad Lead **63358519**. Lectura completa de 366 eventos en cuatro páginas encuentra un entrante WABA de ese talk a `1797260847` = 14/12 15:07:27 UTC (10:07:27 Perú). Ventana conservadora, por declaración visual de minuto del responsable: hasta **15/12/2026 15:07:00 UTC / 10:07 Perú**. Esto acredita ventana del contacto, no asociación de la conversación al nuevo Lead ni configuración interna del bot. Antes de enviar, el responsable debe verificar visualmente en Kommo el destino/conversación que usará el bot del Lead nuevo; nunca reutilizar el anterior.

Etapa actual no compatible con devolución directa: origen permitido por el control es 95238179 («10. Disfraz Entregado/RECIBÍ»), destino 95238183 («11. Devolución»). No ampliar etapas ni mover manualmente para saltar recojo.

### Secuencia del aplicativo y barreras de autorización
1. Abrir Alquileres y Contratos → Nuevo contrato. Elegir una prenda QA disponible del almacén operativo, sin traslado si se quiere simplificar. Continuar con cliente; seleccionar ficha QA exacta, no ALEXIS CASAS con cumpleaños previo.
2. Seleccionar Lead de Kommo, escribir 66146041 y Verificar. Confirmar contacto/teléfono y documento 005810959. Si la ficha exige dirección o respuesta de datos personales, registrar datos reales y decisión del participante; no inferir consentimiento comercial ni añadir promoción.
3. Completar fechas, sede, importes y detalles QA; confirmar identidad. Elegir «Lo recogerá después» para separar recojo o «El cliente se lo lleva ahora» para atención inmediata.
4. **Detenerse antes de Generar contrato/reserva o confirmar firma mientras rija «no enviar».** El asistente llama automáticamente `dispararEnvioKommo` ACEPTADO al crear, y RECIBI al entregar; puede generar WhatsApp y cambios de etapa. No hay garantía de guardado final silencioso ni se creó excepción. Requiere autorización expresa de estas comunicaciones contractuales antes de continuar. «Guardar y salir» solo preserva borrador, no formaliza un contrato ni reserva número.
5. Tras dicha autorización, formalizar ACEPTADO. Anotar el número generado. Para recojo separado, botón «Entregar», completar garantía y firma RECIBÍ → «Confirmar entrega e imprimir». Verificar Lead 66146041 en todas las filas del contrato y etapa 10 remota; no avanzar si el envío quedó pendiente o incierto.
6. Anotar T0 posterior a las históricas y anterior a la devolución QA. En Recepción, buscar SKU/documento, elegir el alquiler QA, revisar cada pieza, fecha real y cargos/observaciones si corresponden → «Confirmar Devolución». Si hay varias prendas, completar todas hasta generar la recepción final. Mantener controles generales apagados.
7. Comunicar número de contrato para localizar UUID exacto de la devolución. Verificar cliente/contacto/Lead, todas las prendas y ausencia de anulación. Autorizar explícitamente **solo ese contrato/UUID**, incluido posible mensaje de agradecimiento por cambio de etapa. Entonces habilitación temporal de devolución con corte T0, scheduler false, una llamada administrativa `{outbox_id: UUID}`; comprobar solo esa fila `etapa_confirmada` y apagar devolución inmediatamente. Las otras 27 filas no se procesan por antigüedad o selección exacta.
8. Autorización separada de **un lanzamiento V3**: comprobar ventana aún vigente, conversación/destino del bot y Lead nunca usado; configurar modo QA con UUID y contacto 77698459 exactos, registro_automatico false, corte T0 y ventana verificada. Una invocación administrativa de `kommo-cumpleanos-auto`; si incierto, no repetir.
9. Alexis verifica recepción y responde DD/MM. Nueva lectura administrativa de la misma solicitud devuelve candidata; en `/cumpleanos-prueba`, seleccionar solicitud reciente del Lead **66146041**, no pulsar «Preparar» ni «Lanzar Salesbot», y confirmar la fecha candidata. Comprobar en Clientes comercial origen Capturado mediante WhatsApp. Apagar QA y verificar integridad, sin restablecer intentos.
10. Solo después de QA funcional satisfactorio, planificar/autorización independiente para modo operativo y programación. Requiere plantilla V3 WABA aprobada y configuración visual del bot para funcionar fuera de ventana. Este contrato solo prueba caso válido; OMITIR, inválida y vencimiento requieren escenarios independientes, nunca reutilizar Lead 66146041.

Pruebas repetidas: 54/54 Vitest, 29/29 Deno con Kommo simulado, 24 comprobaciones PostgreSQL16 con tres carreras y SQL real; build OK. Browser autenticado: Alquileres, Recepción y `/cumpleanos-prueba` visibles sin guardar ni lanzar. QA integral con comunicaciones permanece pendiente, no certificado.

## Preflight devolución QA 000906 — 14/12/2026 20:37 UTC
- Contrato 000906: una fila (`a238b188-…`), cliente QA `042cf84e-…`, Lead 66146041, activo, sin devolución real. Envíos ACEPTADO y RECIBI `enviado_kommo`.
- Kommo GET Lead 66146041: embudo correcto, etapa «10. Disfraz Entregado/RECIBÍ», contacto único 77698459.
- Cola: 27 pendientes, última creada 19:18:42 UTC. **T0 fijado = 2026-12-14T20:37:00Z** (posterior a todas, anterior a la devolución QA).
- Controles sin cambios: devolución, scheduler y cumpleaños apagados. Con todo apagado, «Confirmar Devolución» solo encola la fila; nada se procesa hasta la llamada exacta por UUID autorizada.

## Reprocesamiento autorizado devolución QA 000906 — 14/12/2026 20:51 UTC
- Previo: Lead 66146041 en etapa 10 (95238179), sin cambio de etapa en el intento 1; build `rc-2e-7b35d3adda40` redesplegado; 27 devoluciones ajenas pendientes con 0 intentos.
- Intento 1 (generación 1, 20:48:05 UTC): `KOMMO_AGRADECIMIENTO_ROLLBACK_NOT_CONFIRMED`, sin PATCH de etapa. Se conserva como `intentos=2`/`claim_generation=2` en la fila y en los logs.
- Reencolado solo `6ff55b4e-…`; control habilitado con corte T0, una llamada `{outbox_id}` → `processed:1`; control apagado de inmediato.
- Resultado: `etapa_confirmada`, autorización `reset_y_confirmada`, Lead en etapa 11 (95238183) con casilla de agradecimiento marcada; WhatsApp `no_confirmado` (Kommo no informa entrega).
- Elegibilidad cumpleaños: sin cumpleaños, sin solicitud para el Lead 66146041 (la única previa está cancelada y es del Lead 63358519). Salesbot no ejecutado.

## Solicitud de cumpleaños QA 000906 — 14/12/2026 20:53 UTC
- Agradecimiento recibido por el responsable a las 15:51 Perú.
- Control `kommo_cumpleanos_automatica` creado en modo `qa` (outbox 6ff55b4e…, contacto 77698459, ventana hasta 2026-12-15T15:07:00Z, `registro_automatico:false`, 48 h). Sin cron de cumpleaños.
- Una llamada administrativa → `nueva: bot_lanzado` (POST 209417 aceptado). Solicitud `5f585446-fbda-4023-9574-766fc3476db3`, origen devolución, `bot_iniciado` 20:53:49 UTC, vence 16/12 20:53 UTC.
- 27 devoluciones ajenas: pendientes, 0 intentos. Disparadores del Salesbot no verificables por API (solo `active:true`).

## Captura de respuesta QA 000906 — 14/12/2026 20:55 UTC
- Lead 66146041: campos 3914877 y 3914881 = UUID `5f585446-…`; 3914879 = `15/12`.
- Una lectura administrativa → `respuesta: candidata_revision_admin`; solicitud en `respuesta_candidata` (día 15, mes 12). Sin cumpleaños guardado.
- Control QA de cumpleaños apagado (`habilitado:false`) tras la captura. 27 ajenas pendientes, 0 intentos.
