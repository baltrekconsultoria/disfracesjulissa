# Cumpleaños no guardado — cliente ANDRE ARCHIMBAUD (DNI 46783956)

## Qué pasó (comprobado hoy, solo lectura)

Horas en UTC (Lima = UTC − 5).

| Hora | Hecho |
|---|---|
| 15:47:03 | La devolución del contrato 000913 se confirmó en Kommo (Lead 62861155). |
| 15:51:05 | Se creó la solicitud de cumpleaños y Kommo aceptó lanzarla sobre ese mismo Lead. |
| 15:53:48 – 15:53:50 | En Kommo, la usuaria Estefania Buendia Duran eliminó los Leads 64067973 y 62861155 de este contacto. |
| 15:57:57 | Kommo creó un Lead nuevo (66503845) para el contacto, sin ningún dato de cumpleaños. |

Causa: la respuesta del cliente se guarda en el Lead sobre el que se lanzó la solicitud. Ese Lead se eliminó dos minutos después del envío, antes de que el cliente respondiera, así que la respuesta no quedó escrita en ningún campo. El Lead nuevo no pertenece a la solicitud y está vacío.

Estado actual en el aplicativo:

- La solicitud del 000913 sigue «en espera de respuesta» y ya no puede recibirla. Vencerá sola el 01/01/2027 15:51 UTC.
- El cliente no tiene cumpleaños registrado.
- La devolución del contrato 000910 del mismo cliente quedó en revisión manual a las 16:02, porque su Lead (64067973) es uno de los eliminados.
- No se envió ningún mensaje repetido.

No comprobado: el texto exacto que respondió el cliente (solo se ve en la conversación de Kommo) y si los Leads eliminados se pueden restaurar desde la papelera de Kommo.

## Pasos

1. Registrar el cumpleaños a mano. En «Clientes y Promociones» → Clientes, abrir a ANDRE ARCHIMBAUD y escribir la fecha que respondió por WhatsApp. Esto lo puede hacer un administrador ahora mismo, sin esperar ningún cambio. Si prefieres, dime la fecha y la registro yo al aprobar el plan.
2. Cerrar la solicitud huérfana del 000913 con el motivo «Lead eliminado en Kommo», para que no quede abierta hasta el 01/01 ni se vuelva a consultar cada hora. No se relanza ni se envía otro mensaje.
3. Hacer que el aplicativo reconozca este caso en adelante: si el Lead de una solicitud ya no existe en Kommo, la solicitud se cierra con ese motivo y aparece así en «Cumpleaños pendientes», en lugar de quedarse esperando en silencio.
4. Dejar la devolución del 000910 en revisión manual, tal como está. No se reintenta ni se le asigna otro Lead.
5. Añadir pruebas del caso «Lead eliminado» y repetir las existentes de cumpleaños y devoluciones. Desplegar solo la función de cumpleaños.

## Qué no se toca

- Kommo: no se restauran, crean ni modifican Leads, y no se envía ningún mensaje.
- Las 29 exclusiones, los controles, las programaciones, V5 y las devoluciones.
- El Lead nuevo 66503845 no se vincula a ningún contrato.

## Recomendación operativa

No eliminar en Kommo los Leads de contratos mientras tengan una devolución o una solicitud de cumpleaños en curso (48 horas desde el envío). Si se eliminan, la respuesta del cliente se pierde.

## Detalles técnicos

- Solicitud `45a4915f-3412-49ba-b5f5-051f95e2759e`, estado `bot_iniciado`, cliente `9ec1eb1e-88de-4bec-b796-25b8e6a7a8b5`, contacto 12974896.
- Evidencia: eventos `lead_deleted` de Kommo (usuario 14110351); `GET /leads/62861155` y `/leads/64067973` devuelven 204; el contacto solo conserva el Lead 66503845; no existe ningún cambio del campo de respuesta 3914879.
- Paso 2: `cumpleanos_solicitud_transicion` de `bot_iniciado` a `rechazada` con `code: lead_eliminado`.
- Paso 3: en `kommo-cumpleanos-auto`, tratar la lectura vacía (204) del Lead como terminal `lead_eliminado` en lugar de error aislado que solo rota la fila; añadir la etiqueta en `CumpleanosPendientes.tsx`. Los errores de red o 5xx siguen sin cambiar el estado.
- Outbox 000910: `fbf8a554-3c01-4075-911f-d4000582fe8e`, `revision_manual`, `LEAD_STAGE_SOURCE_NOT_ALLOWED`.

## Ideas opcionales

- Avisar en «Cumpleaños pendientes» cuando un cliente con solicitud cerrada por Lead eliminado aún no tiene cumpleaños, para registrarlo a mano.
