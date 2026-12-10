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
