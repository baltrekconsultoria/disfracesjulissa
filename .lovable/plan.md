# Auditoría: integración bidireccional Kommo <-> Aplicativo

Diagnóstico del estado actual (verificado en repo y base de datos). No se modificó nada.

## 1. Lo que YA funciona (salida: aplicativo -> Kommo)

- **Contacto y lead**: `_shared/contrato-lead.ts` resuelve o crea contacto por celular peruano normalizado, crea el lead `Contrato N° X — Cliente` y guarda `kommo_contact_id` / `kommo_lead_id` en `clientes` y `alquileres`. Verificado en datos: los contratos 000378/000379/000380 ya tienen lead real en Kommo (62402169, 62402991, 62402999).
- **Cola de envíos**: `kommo_envios` + `_shared/envio-cola.ts` con claim atómico, 5 intentos, backoff creciente, rescate de "procesando" colgados y clasificación de errores en lenguaje de operador.
- **Idempotencia de salida**: `src/lib/kommoContrato.ts` usa una ruta de PDF estable por momento (`{contrato}/ACEPTADO.pdf` y `/RECIBI.pdf`) y no regenera el snapshot; los fallos nunca bloquean la firma.
- **Notas y verificación de adjunto**: nota de adjunto + nota resumen, y `leadHasFile` confirma el archivo antes de marcar enviado.
- **Panel operativo**: `KommoPendientesPanel` y `KommoEnvioStatus` en Alquileres.

## 2. Lo que está PARCIAL o roto hoy

1. **El uploader sigue fallando (bloqueante).** Los 4 envíos vivos están en `error` con 5/5 intentos y `409 part too big, part limit is: 524288`, sin `file_uuid`. Al enviar cada parte como `multipart/form-data` de exactamente 512 KB, el sobre (boundary + cabeceras) empuja el cuerpo por encima del límite. **Ningún PDF ha llegado a Kommo todavía.**
2. **Los envíos agotados no vuelven solos.** `envíosPendientes` filtra `intentos < 5`, así que esos 4 quedan fuera de la cola aunque se corrija el uploader: hace falta un reset explícito de intentos desde el panel.
3. **Las etapas 9 y 10 no se mueven.** El código lee `KOMMO_PIPELINE_ID`, `KOMMO_STAGE_ACEPTADO_ID` y `KOMMO_STAGE_ENTREGADO_ID`, pero esos secretos **no existen** en el proyecto (solo hay `KOMMO_SUBDOMAIN`, `KOMMO_ACCESS_TOKEN` y los dos de prueba). Hoy el lead se crea en el pipeline por defecto y nunca avanza; el propio código deja el aviso "Etapa omitida".
4. **Sin verificación de pipeline/etapa.** Se comprueba el adjunto, pero nunca se lee `pipeline_id` / `status_id` real del lead, así que no hay forma de afirmar "llegó al pipeline correcto".
5. **Cron no confirmado.** Existe `kommo-retry-queue` con `verify_jwt = false` y token, pero no hay evidencia en el repo de una programación automática: hoy la cola avanza solo cuando alguien pulsa "Procesar cola".

## 3. Lo que NO EXISTE (todo el Flujo A entrante)

- **No hay endpoint inbound de Kommo.** Las funciones existentes son todas de salida (`kommo-send-contrato`, `kommo-sync-lead`, `kommo-retry-queue`, `kommo-update-test`). Nada escucha la etapa 8 (status 110350100).
- **No hay tabla de eventos entrantes ni idempotencia inbound** (sin registro de webhook recibido, sin deduplicación por lead + etapa + timestamp).
- **No hay campo de origen.** Ni `clientes` ni `alquileres` distinguen "redes/Kommo" de "tienda física".
- **No hay creación de reserva desde datos de Kommo.** `useCreateAlquilerGrupo` (frontend, sesión de usuario) es hoy el único camino para crear una reserva; requiere disfraces ya elegidos por SKU, almacenes y fechas, y el trigger `fn_validate_alquiler_disponible` exige disponibilidad. Un bot de Kommo no puede aportar eso.
- **No hay envío por WhatsApp.** El PDF se adjunta al lead; que salga al cliente por WhatsApp depende de una automatización dentro de Kommo, no del aplicativo. Hoy la UI no promete lo contrario, pero tampoco existe el mecanismo.

## 4. Contradicciones con el objetivo

- El lead se crea **por contrato** (`Contrato N° X — Cliente`). En el Flujo A el lead **ya existe** desde la etapa 1 y debe reutilizarse, no crearse otro; hoy solo se reutiliza si un envío previo del mismo número de contrato dejó `kommo_lead_id`.
- `findOrCreateContact` exige celular peruano válido y **bloquea** el envío si falta. En Flujo A el celular llega del bot, así que hay que confiar en el dato entrante y guardarlo en el cliente.
- El número de contrato lo genera la base de datos al insertar el alquiler; en Flujo A el lead existe antes que el contrato, por lo que el vínculo debe ser `lead_id -> reserva`, no `contrato -> lead`.

## 5. Requisitos de datos para crear una reserva desde Kommo

Mínimo imprescindible que el bot de la etapa 8 debe entregar: nombre completo, DNI/CE, celular (9 dígitos), dirección, fecha de recojo y fecha de devolución, y consentimiento de datos personales. Con eso alcanza para **cliente + prereserva**, pero **no** para un alquiler real: falta el disfraz concreto (SKU/UUID), el almacén de origen y la validación de disponibilidad. Recomendación: el inbound crea/actualiza cliente y una **prereserva** (borrador) vinculada al lead; una persona la completa en el aplicativo eligiendo disfraces y confirma, y ahí se genera el contrato.

## 6. Orden técnico recomendado

1. **Arreglar el uploader** (bloqueante para todo lo demás): tamaño de parte con margen (~480 KB) y/o envío binario sin sobre multipart, probado contra Kommo con el PDF real de 000378.
2. **Configurar los secretos de pipeline**: `KOMMO_PIPELINE_ID=12309759`, `KOMMO_STAGE_ACEPTADO_ID=96344683`, `KOMMO_STAGE_ENTREGADO_ID=95238179`.
3. **Reprocesar lo acumulado**: reset de intentos de los 4 envíos en error y verificación posterior.
4. **Verificación de entrega**: leer `pipeline_id`/`status_id` reales del lead tras adjuntar y mostrarlo en el panel ("Lead X · Etapa Contrato aceptado").
5. **Cron real** de la cola cada 10-15 minutos.
6. **Inbound Flujo A**: función pública `kommo-inbound` con secreto compartido, tabla `kommo_eventos_inbound` (idempotencia por id de evento/lead+etapa), campo `origen` en clientes y alquileres, y creación de cliente + prereserva vinculada a `kommo_lead_id`.
7. **Bandeja de prereservas** en Alquileres: completar disfraces y confirmar; a partir de ahí el flujo existente (contrato, firma ACEPTADO -> etapa 9, RECIBÍ -> etapa 10) ya funciona sin cambios.
8. **WhatsApp**: automatización dentro de Kommo disparada por el cambio a etapa 9/10 que reenvíe el archivo del lead; documentar que el aplicativo entrega el PDF al lead, no al chat.

## 7. Nota sobre lo que hoy NO se puede afirmar

Hasta que el paso 1 pase, cualquier afirmación de "el PDF llegó al pipeline correcto" es falsa: no hay archivos en Kommo y las etapas no están configuradas.
