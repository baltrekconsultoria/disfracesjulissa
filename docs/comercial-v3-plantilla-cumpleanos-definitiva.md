# Plantilla de cumpleaños V3 — verificación y activación preparada

Fecha de verificación: 14/12/2026, después de la aprobación comunicada por Kevin Ramos.

**Estado: preparación de solo lectura. NO-GO para activación permanente todavía.** No se modificó el Salesbot, no se ejecutaron mensajes, no se activaron automatizaciones y no se procesaron devoluciones excluidas.

## 1. Plantilla acreditada en Kommo

Consultas realizadas exclusivamente con GET:

- `GET /api/v4/chats/templates?limit=250`: 12 plantillas; la nueva aparece en `_embedded.chat_templates`.
- `GET /api/v4/chats/templates/145931?with=reviews`: HTTP 200.
- `GET /api/v4/bots/209417` y `/209475`: HTTP 200, ambos con `settings.active=true`.

| Propiedad | Valor verificado |
|---|---|
| ID interno Kommo | **145931** |
| Nombre | `dj_solicitud_cumpleanos_v1` |
| Tipo | `waba` |
| Categoría | `MARKETING` |
| Idioma | `es` |
| WABA seleccionado | `500319324233101` |
| Revisión | `78107` |
| Canal/fuente de la revisión | **31554** |
| Estado de la revisión | **approved** |
| En revisión | `false` |
| Botones, adjuntos y variables | Ninguno |

Contenido exacto devuelto por Kommo:

> ¡Gracias por elegir Disfraces Julissa! 🎭  
> Nos gustaría conocer el día de tu cumpleaños para acompañarte en tus próximas celebraciones.  
> ¿Podrías indicarnos tu día y mes de nacimiento?  
> Ejemplo: 15/08.  
> Si prefieres no compartirlo, responde OMITIR.

La aprobación y el canal están acreditados por la revisión de Kommo. La API no muestra los pasos internos ni los disparadores de los Salesbots; `active=true` solo significa que pueden lanzarse. La eliminación de disparadores independientes de V3 y V5 es una declaración del administrador, no una comprobación que la API permita repetir.

## 2. Configuración definitiva de Lovable, preparada pero NO guardada

El procesador `kommo-cumpleanos-auto` ya admite plantilla en modo operativo. Antes de cada lanzamiento vuelve a consultar la plantilla y exige WABA, Marketing, español y revisión aprobada para la fuente 31554. No depende de la ventana de 24 horas cuando se configura así.

Configuración completa propuesta para `app_internal_config.kommo_cumpleanos_automatica`. Permanece apagada y **no fue escrita**:

```json
{
  "habilitado": false,
  "modo": "operativo",
  "inicio_at": "2026-12-14T23:23:00Z",
  "actor_id": "c9a0c5ca-554a-420d-8a2f-8a70ededc3dc",
  "plantilla_waba_id": 145931,
  "fuente_whatsapp_id": 31554,
  "registro_automatico": false,
  "vigencia_horas": 48
}
```

El `inicio_at` anterior es el corte de preparación, no una autorización para procesar lo ocurrido después. En la activación real debe sustituirse por el instante exacto de activación para excluir toda devolución anterior. Después se cambia `habilitado` a `true` solo con una autorización independiente. No se añade `whatsapp_ventana_hasta`: ventana y plantilla son alternativas excluyentes.

La aprobación de Meta permite usar la plantilla fuera de la ventana de 24 horas, pero no prueba entrega ni elimina el requisito de consentimiento. Kommo sigue siendo el único emisor.

## 3. Consentimiento, BAJA, duplicados y programación

| Control | Resultado actual |
|---|---|
| Consentimiento aplicable | **Bloqueado:** hay 0 consentimientos promocionales registrados. La plantilla es Marketing; hace falta consentimiento WhatsApp explícito, vigente, con evidencia y para el número exacto. Una conversación o un contrato no lo sustituyen. |
| BAJA | Existe 1 BAJA registrada. V5 la aplica a sus audiencias, pero **V3 no consulta actualmente esa exclusión**. |
| OMITIR | Cierra la solicitud como `omitida`, pero **V3 no impide una nueva solicitud futura** en otra devolución y otro Lead. Debe convertirse en exclusión V3 persistente salvo decisión administrativa posterior expresa. |
| Duplicados por devolución | Una solicitud por `outbox_id`, con índice único y creación bajo bloqueo. |
| Duplicados por cliente/Lead | Una solicitud abierta por cliente y por Lead; un Lead con bot iniciado no puede reutilizarse. |
| Identidad y teléfono | Cliente activo, Contacto exacto, contacto principal del Lead y teléfono de ficha = teléfono de Kommo. |
| Resultado incierto | Se conserva `bot_iniciado`; nunca se relanza automáticamente. |
| Registro de fecha | `registro_automatico=false`; toda respuesta válida requiere confirmación administrativa. |
| Automatización V3 | Apagada; no existe cron de cumpleaños. |
| Devoluciones | Control y scheduler apagados. Las **29 exclusiones permanentes** siguen en `revision_manual`, con 0 intentos. |
| Cron existente | Solo `kommo-retry-queue`, cada 15 minutos; no se modificó. |
| Solicitudes V3 | 5 históricas: 2 confirmadas y 3 canceladas; ninguna abierta. |

**Bloqueadores antes de activar:** incorporar en el servidor de V3 la revalidación de consentimiento, BAJA y OMITIR persistente; probar carreras y revocación antes del único POST; configurar visualmente la plantilla y el canal en el Salesbot; certificar un QA fuera de ventana con un participante que haya dado consentimiento explícito.

## 4. Salesbot V3: flujo que debe conservarse

La propuesta nativa completa está en `docs/comercial-v3-salesbot-209417-propuesta.json`. **No fue importada ni guardada en Kommo.** Kevin proporcionó el JSON actual de V3 y el paso de plantilla del Salesbot V5 que ya superó un envío QA; ese paso acredita la sintaxis `send_message`, `template_id` y `chat_sources`.

La comprobación estructural comparó la propuesta con el JSON recibido: los pasos 0, 1, 3, 4, 5, 6, 7, 11 y `conversation:false` son idénticos; los cierres conservan textos, destinatario y errores, y solo fijan el canal. El paso 2 usa la plantilla 145931 y la fuente 31554, conserva el salto al paso 3 y dirige el error al paso 5. SHA-256 de la propuesta: `9fd0e33c80264801c0aa400d4ff833b2696b883ec8e28e4f5f9992168cfc0d66`. Esta validación no sustituye la aceptación del editor Kommo ni el QA funcional fuera de ventana.

La actualización cambia únicamente el paso 2 de texto libre por el paso nativo **Mensaje → plantilla WhatsApp**, seleccionando:

- plantilla interna **145931** (`dj_solicitud_cumpleanos_v1`);
- canal/fuente WhatsApp **31554**, sin `last_active` como sustituto del canal;
- WABA **500319324233101**;
- destinatario: contacto principal del Lead;
- sin disparadores independientes y sin reintentos.

Deben permanecer intactos:

1. Salida `sin_solicitud` si el campo 3914877 no contiene el UUID preparado por Lovable.
2. Copia del UUID de 3914877 al acuse 3914881 antes de preguntar.
3. Captura de la respuesta del cliente en 3914879.
4. Reconocimiento de DD/MM y OMITIR.
5. Agradecimiento para fecha con forma válida: «¡Muchas gracias por compartir tu respuesta! 🥳\n\nEsperamos verte pronto en Disfraces Julissa. 🎭✨».
6. Respuesta a OMITIR: «¡Entendido, no te preocupes! 😊\n\nEsperamos verte pronto en Disfraces Julissa. 🎭✨».
7. Respuesta no reconocida: «¡Gracias por responder! 😊 No pudimos reconocer la fecha. Un asesor podrá ayudarte.».
8. Avisos internos de error de los pasos 5 y 11, todos los `goto`, validaciones y `conversation:false` del JSON recibido.
9. Ningún mensaje afirma que la fecha quedó registrada; Lovable siempre la deja como candidata para confirmación administrativa.

## 5. Pasos mínimos para la activación permanente

1. Abrir la propuesta `docs/comercial-v3-salesbot-209417-propuesta.json` y contrastarla con el editor del Salesbot V3 sin guardar todavía. Si Kommo normaliza el JSON al revisarlo, exportar esa forma y repetir la comparación estructural antes de cualquier guardado.
2. Implementar y probar en V3 las barreras de consentimiento, BAJA y OMITIR persistente, incluida una revocación entre la preparación y el lanzamiento. Mantener apagados todos los controles.
3. Registrar consentimiento real y auditable del participante QA; no inferirlo de contratos, cumpleaños o conversaciones.
4. Con autorización separada, aplicar el cambio del Salesbot y hacer **un solo QA fuera de la ventana de 24 horas**, con Lead nuevo y una devolución nueva. Comprobar recepción, UUID, respuesta, OMITIR y agradecimiento según el escenario autorizado. Un 202 solo significa aceptación por Kommo.
5. Apagar el QA y verificar que las 29 exclusiones siguen intactas. Si hay incertidumbre, no repetir.
6. Para producción, fijar `inicio_at` al instante real, habilitar la configuración de cumpleaños y después la automatización de devoluciones. Crear la tarea programada V3 con el token interno existente y el scheduler de devoluciones, nunca antes del QA.
7. Vigilar el primer caso real y conservar el apagado de emergencia: `habilitado=false` en cumpleaños y devoluciones, scheduler apagado. Esto impide nuevos lanzamientos, pero no cancela un POST aceptado ni una ejecución ya iniciada en Kommo.

La auditoría de los 97 lanzamientos anteriores de V5 queda aplazada por decisión del responsable y no forma parte de esta revisión.
