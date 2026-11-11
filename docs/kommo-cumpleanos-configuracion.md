# Configuración pendiente: cumpleaños tras devolución

Esta rama no modifica el Salesbot activo `97050`, no activa automatizaciones y no envía WhatsApp.

## Variables de Edge Function

Configure como secretos, nunca en el frontend ni en el cuerpo de la petición:

- `KOMMO_CUMPLEANOS_WEBHOOK_TOKEN`: valor aleatorio de al menos 32 bytes.
- `KOMMO_CONTACT_FIELD_CUMPLEANOS_DDMM`: ID de un campo de texto de Contacto en Kommo. Debe guardar sólo `DD/MM`; no usar un campo `date`, porque obligaría a inventar un año.
- `KOMMO_SUBDOMAIN` y `KOMMO_ACCESS_TOKEN`: ya existentes, con permiso de actualizar Contactos.

## Salesbot nuevo (no editar 97050)

1. Crear y probar un Salesbot separado, disparado únicamente tras la devolución confirmada en etapa `11`.
2. Antes de preguntar, verificar que el contacto sea elegible y tenga consentimiento promocional válido según la política aprobada. El consentimiento contractual general no habilita promoción.
3. En el bloque de respuesta, enviar un `POST` HTTPS a `kommo-cumpleanos-respuesta` con la cabecera `x-kommo-cumpleanos-token` y JSON:

```json
{
  "message_id": "identificador-estable-del-mensaje",
  "lead_id": 123,
  "contact_id": 456,
  "tipo_respuesta": "fecha",
  "respuesta": "29/02",
  "consentimiento_version": "marketing-cumpleanos-v1"
}
```

4. `message_id` debe ser estable por mensaje entrante. No usar hora actual ni texto libre como identificador.
5. Sólo enviar `tipo_respuesta: "baja_marketing"` cuando el cliente exprese inequívocamente una baja general (por ejemplo, `BAJA`, `STOP`, `NO QUIERO PUBLICIDAD`). Una respuesta como `no gracias` debe enviarse como `rechazo` y no cambia la suscripción promocional.
6. Para `fecha_invalida`, el Salesbot solicita corrección exactamente en `DD/MM`. La función no envía WhatsApp.

## Controles antes de habilitar

- Confirmar que el Salesbot puede fijar un header secreto; si no puede, interponer un relay autenticado que lo añada. No usar un token como parámetro de URL.
- Verificar que el `contact_id` remitido sea el principal del Lead y que el Lead esté asociado al cliente local: la función vuelve a comprobar ambos extremos.
- Ejecutar los casos de prueba con Lead/Contacto ficticios. No usar el piloto `000887`.
- Revisar el caso de fallo parcial: si Kommo guarda y Lovable falla, reenviar el mismo `message_id`; la función repara de forma idempotente.
