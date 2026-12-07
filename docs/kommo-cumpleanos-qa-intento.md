# QA aislado: correlación de intento de cumpleaños

## Primer lanzamiento con el widget v5

- Un eventual lanzamiento autorizado de `DJ - PRUEBA TÉCNICA WIDGET` sobre el Lead `65255419`, con `qa_enable` vacío, sólo comprueba el arranque del bot si se observa la salida `probe_ready`. El widget no ejecuta `widget_request`, así que el resultado no acredita la entrega de un JWT ni la autenticación del endpoint. Kommo vincula el lanzamiento al contacto del chat. La viabilidad depende de los requisitos de chat de esa cuenta y sigue sin confirmarse para un Lead con sólo teléfono. [Lanzar un Salesbot](https://es-developers.kommo.com/reference/lanzar-salesbot)
- Omitir la prueba negativa real de `403 QA_LEAD_NOT_ALLOWED` sobre el Lead `65255419`. El receptor corta antes de llamar a `return_url` y el bot podría quedar esperando. El `202` de `stop` confirma que se creó la tarea de detención. Falta verificar que esa operación libere un bot que espera la continuación del widget tras un `403`. La evidencia válida para este rechazo es la [prueba local con JWT sintético](../src/test/kommoCumpleanosQaPrepareEndpoint.test.ts), que comprueba el `403` con QA deshabilitado sin insertar intentos ni invocar `return_url`. [Continuación del widget](https://developers.kommo.com/reference/salesbot-widget-block-execution-confirmation) · [Detener un Salesbot](https://developers.kommo.com/reference/stop-salesbot)
- **Comprobación nativa con Deno pendiente.** `deno check --cached-only --no-lock --node-modules-dir=manual supabase/functions/kommo-cumpleanos-qa-preparar/index.ts` se detuvo al resolver `npm:zod@3.23.8` porque `node_modules` no contiene esa versión. Vitest usa el Zod local mediante un alias de pruebas. Completar la comprobación con la versión fijada antes del despliegue QA.

## Widget v4 para controles visibles

Para la prueba manual use `disfraces-julissa-kommo-widget-probe-v4.zip`
(manifiesto `0.1.3`) y seleccione `QA: preparar UUID de intento` en el
Salesbot de prueba sin disparadores. Deben verse los cinco campos manuales:
`qa_prepare_url` (url), `qa_enable` (texto), `qa_attempt_field_id`,
`qa_response_field_id` y `qa_response_attempt_field_id` (numeric). Use el
endpoint QA autorizado, `ENABLE_QA_CAPTURE_ATTEMPT` y A/R/RA. Cerrar y volver
a abrir el bloque debe conservar los valores. Si falta cualquiera de ellos,
la salida es solamente `probe_ready` y no hay solicitud HTTP.

## Alcance y decisión

Esta prueba demuestra sólo que Salesbot puede conservar un UUID emitido por el servidor en un Lead y copiarlo junto a una respuesta posterior. No escribe cumpleaños, consentimiento ni Contactos; no activa el receptor productivo (`CAPTURE_PROTOCOL_NOT_CONFIGURED`).

Kommo documenta que la respuesta de `widget_request` queda disponible en bloques posteriores como `{{json.<clave>}}`, y que `set_custom_fields` acepta placeholders para campos de Lead. La prueba debe confirmar esas dos capacidades en esta cuenta concreta antes de construir el worker.

## Preparación requerida en Kommo (requiere autorización)

Crear **tres campos de texto de una línea en Lead** (tipo entidad `2`; no Contacto, porque la correlación es por ejecución/Lead):

| Nombre visible recomendado | Uso | Valor máximo recomendado |
| --- | --- | --- |
| `QA TEC · Cumpleaños · Intento UUID` | `capture_attempt_id` | UUID, 36 |
| `QA TEC · Cumpleaños · Respuesta temporal` | `capture_response` | texto corto, 32 |
| `QA TEC · Cumpleaños · UUID de respuesta` | `capture_response_attempt_id` | UUID, 36 |

Anotar los tres IDs numéricos. No reutilizar campos comerciales ni de contacto. No crear los campos ni editar un bot sin autorización explícita del administrador de Kommo.

## Flujo del Salesbot de prueba

Usar el Salesbot de prueba sin disparadores; nunca 97050. Sustituir `A`, `R` y `RA` por los IDs de los campos y usar únicamente URLs QA aisladas.

El widget incluido en esta rama ahora expone `QA: preparar UUID de intento`. Configurar sus cinco campos manuales con la URL de `kommo-cumpleanos-qa-preparar`, `ENABLE_QA_CAPTURE_ATTEMPT` y los IDs A/R/RA. Si falta uno, produce sólo la salida inerte `probe_ready`.

Antes de desplegar sólo a QA: aplicar `20261112140000_kommo_cumpleanos_qa_intentos.sql` al proyecto aislado y configurar `KOMMO_CUMPLEANOS_QA_ENABLED=true`, `KOMMO_CUMPLEANOS_QA_LEADS=<id-ficticio>` y las credenciales existentes del widget (`KOMMO_ACCOUNT_ID`, subdominio, client UID y secret). La allowlist debe contener exclusivamente el Lead ficticio. El endpoint no almacena JWT ni capability URL y no tiene cron.

1. Widget `prepare`: POST autenticado de `widget_request` con `data: { purpose: 'qa_prepare_attempt', lead_id: '{{lead.id}}' }`.
2. El servicio QA verifica el JWT y el Lead autorizado, crea un UUID y continúa el bot con `{ data: { attempt_id: '<uuid>' } }`.
3. En el bloque posterior, ejecutar `set_custom_fields`: `type: 2`, `custom_fields_id: A`, `value: '{{json.attempt_id}}'`.
4. Mostrar el texto de prueba: `QA técnica: escribe A-29/02` y esperar respuesta.
5. En `answer`, primero guardar `{{message_text}}` en `R`; inmediatamente después guardar `{{lead.cf.A}}` en `RA`.
6. Terminar el bot. Para esta primera prueba no se notifica ni procesa backend: se inspeccionan los tres campos por UI/API.

Ejemplo de las dos acciones de respuesta:

```json
[
  {"handler":"action","params":{"name":"set_custom_fields","params":{"type":2,"custom_fields_id":R,"value":"{{message_text}}"}}},
  {"handler":"action","params":{"name":"set_custom_fields","params":{"type":2,"custom_fields_id":RA,"value":"{{lead.cf.A}}"}}}
]
```

## Ejecución y evidencias

Usar un Lead ficticio nuevo, fuera del piloto 000887, con un contacto ficticio y sin automatizaciones. Capturar: fuente del bot, IDs de campos, tarjeta antes/después y `GET /api/v4/leads/{id}` autenticado sin tokens en la evidencia.

Ejecutar tres casos, anotando UUID, texto y `updated_at` de Lead:

1. **A:** enviar `A-29/02`. PASS si `R=A-29/02` y `A=RA` con UUID válido.
2. **Cerrar A (obligatorio):** no editar tablas manualmente. Un administrador de QA, usando una conexión/runner que autentique como `service_role`, ejecuta la RPC `cerrar_kommo_cumpleanos_qa_intento` con el UUID de A, el ID del Lead, `cerrado_por` (identificador del operador) y `motivo_cierre` (p. ej. `QA A verificado antes de B`). Debe devolver `outcome=closed` y crear exactamente una fila en `kommo_cumpleanos_qa_intento_transiciones`. Repetir con los mismos cuatro valores debe devolver `already_closed` sin una segunda auditoría; cambiar actor o motivo debe rechazar. Nunca cerrar `continuacion_incierta`: requiere reconciliación previa.
3. **B:** iniciar una nueva ejecución sólo después del cierre correcto de A; enviar `B-28/02`. PASS si A y RA cambian al nuevo UUID antes de escribir B y R=B. Si B conserva el UUID de A, FAIL.
4. **Replay:** repetir el webhook de preparación con la misma capability sólo en el entorno aislado. PASS si no crea/acepta un segundo UUID para la misma ejecución; `unknown` o rechazo requiere reconciliación. No repetir una capability con resultado incierto.

## Criterios de aprobación

PASS solamente si el UUID retornado se materializa en el Lead mediante `{{json.attempt_id}}`, el valor leído desde `{{lead.cf.A}}` se copia a RA en la misma respuesta, y B no puede sobrescribir silenciosamente A mientras A sigue abierta. FAIL si falta cualquier placeholder, el orden no se conserva, se reutiliza un UUID, o la lectura API no refleja los tres valores.

Un PASS habilita diseñar el endpoint de preparación durable y el worker fenced; no habilita aún producción. Un FAIL mínimo viable: conservar el campo temporal y usar un flujo manual de revisión, sin escritura automática de cumpleaños.
