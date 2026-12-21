# Incidencia V3 — contrato 000911: informe de ejecución controlada

Fecha de comprobación: 21/12/2026, después del ciclo de las 20:51 UTC (15:51 Lima).

## Dictamen

**GO técnico para la corrección de autenticación de devoluciones.** La tarea programada entró, confirmó la devolución una sola vez y los tres ciclos posteriores no la repitieron. El ciclo automático de cumpleaños creó una única solicitud y Kommo aceptó el lanzamiento del bot con HTTP 202.

**Cierre funcional de WhatsApp pendiente:** HTTP 202 acredita aceptación, no entrega. No se ha inspeccionado la conversación para certificar el agradecimiento ni la entrega de la solicitud. Kommo ya contiene una respuesta correlacionada `27/11`, pero aún no consta como candidata en Lovable Cloud ni como cumpleaños confirmado. No se confirma ni se procesa manualmente en esta supervisión.

## Alcance y versión efectiva

- Autorización y despliegue realizados previamente el 21/12/2026; despliegue efectivo registrado a las **19:54:27 UTC (14:54:27 Lima)**.
- Corrección de referencia: `7efb23fb737b43cb3c20277ae96fc50358f33a36`.
- Única función redesplegada: `kommo-process-devoluciones`. Cambio de configuración: `verify_jwt=false`, manteniendo la autenticación interna. Sin migraciones ni cambios en la interfaz o el bot de cumpleaños.
- El sello de arranque sigue mostrando `rc-2e-e1e58bf9a8ae-20261215T145546Z`: no se cambió el módulo de sello. No debe confundirse ese sello heredado con el commit de la corrección de configuración.
- En esta revisión posterior solo se consultaron datos, logs, tareas y dos GET de Kommo. No se invocaron procesadores, no se crearon contratos ni consentimientos, no se cambiaron controles ni se enviaron mensajes manualmente.

## Cronología y evidencias

| Hora UTC (Lima: UTC−5) | Evidencia | Resultado |
|---|---|---|
| 19:54:27 | Despliegue previo autorizado | Solo devoluciones; llamadas sin credenciales y con credencial ajena rechazadas por la función, sin efectos según la comprobación previa |
| 20:02:02–20:02:06 | Ejecución `9022be5b-55bc-45e2-a002-27bb228b4e0c` | `completado`, automático, HTTP 200 |
| 20:02:06.302 | Outbox `090d37c6-e9b1-44a5-ac72-e1ccfc3364fb` | `etapa_confirmada`, **1 intento**, sin código de error; autorización `reset_y_confirmada` |
| 20:17 | Ejecución `e6575c07-f53f-4ecf-98bf-7de504970dbf` y respuesta 12669 | HTTP 200, `processed:0` |
| 20:32 | Ejecución `195447aa-e8ca-4287-ad5c-56b32e11c7a1` y respuesta 12671 | HTTP 200, `processed:0` |
| 20:47 | Ejecución `3a2e8052-9688-4eef-affb-f11062255754` y respuesta 12673 | HTTP 200, `processed:0` |
| 20:51:03.919 | Solicitud `78e0efc8-fe97-484c-acd9-1f38430ee21a` | Creada para 000911 y vinculada al mismo outbox |
| 20:51:06.139 | Reserva de lanzamiento | `bot_iniciado`; consentimiento real `339977ee-adc0-4bed-b0e0-dbec08939d23`, revisión 1, teléfono exacto verificado |
| 20:51:06.401 | Resultado persistido y log de Kommo | Único POST observado al bot: **202**, solicitud aceptada; no prueba entrega |
| 20:51:06.595 | Log de la petición Edge | `kommo-cumpleanos-auto`: POST HTTP **200** |
| Lectura posterior | GET Lead 66245203 | Etapa 95238183 (11), abierto, casilla 3914317 marcada; campos 3914877 y 3914881 contienen la misma solicitud nueva, campo 3914879 contiene `27/11` |
| Lectura posterior | GET contacto 80614889 | Principal del Lead; único teléfono `+51991532077` |

La solicitud local sigue en `bot_iniciado`, sin `respuesta_dia` ni `respuesta_mes`. El código revisado recoge las respuestas abiertas al principio del ciclo horario; una respuesta posterior al lanzamiento se revisará en un ciclo posterior (siguiente previsto: **21:51 UTC / 16:51 Lima**). Se requiere confirmación administrativa para registrar la fecha. No se garantiza aquí el resultado de ese ciclo futuro.

## Discrepancia adicional observada: respuesta de la tarea de cumpleaños

La fila `net._http_response` 12674 no conserva un HTTP 200: `status_code` y `content` están vacíos y `error_msg` indica **timeout de 5000 ms**, total 5009.165 ms. Sin embargo, la función terminó con HTTP 200 a las 20:51:06.595, y la reserva, el 202 de Kommo y la persistencia del lanzamiento están acreditados independientemente.

Por tanto, **no se informa que la tarea recibió una respuesta HTTP 200**: se informa que la función terminó con 200 después de que su solicitante agotara el tiempo de espera. La configuración privada declara `timeout_milliseconds:55000`; no se ha comprobado por qué la llamada real tuvo 5000 ms ni se modificó la tarea. Esta discrepancia queda pendiente de diagnóstico de solo lectura. No debe motivar un relanzamiento manual: el efecto externo ya fue aceptado y el estado durable conserva el lanzamiento.

## Integridad y configuración final

- Devolución 000911: permanece en 1 intento; no hay filas en `pendiente`, `error`, `procesando` o `verificacion_pendiente` al consultar la cola.
- **29 exclusiones permanentes intactas**: todas en `revision_manual`, código `EXCLUSION_PERMANENTE`, fecha de modificación mínima y máxima `2026-12-14 22:37:03.082277+00`.
- Solicitudes: **5 → 6**, por la única solicitud operativa de 000911. Consentimientos: **3 → 3**; aceptaciones comerciales: **3 → 3**; BAJA: **1 → 1**, respecto de los conteos previos documentados.
- Controles de devoluciones automática/programada y cumpleaños automático/programado siguen habilitados; sin cambios desde **15/12/2026 00:01:23.543865 UTC**.
- Corte de ambas automatizaciones intacto: **15/12/2026 00:01:09.409845 UTC**.
- Cumpleaños: modo operativo, plantilla 145931, fuente 31554, vigencia 48 h, `registro_automatico:false`.
- Tareas existentes y activas: 1 (`*/15 * * * *`, reintentos), 5 (`51 * * * *`, cumpleaños), 6 (`2-59/15 * * * *`, devoluciones). No se añadieron tareas ni se modificó V5.
- Esta revisión no compara una huella de todas las filas de todos los módulos: las garantías de integridad anteriores se limitan a las comprobaciones enumeradas.

## Pruebas

Durante la fase de preparación/despliegue, antes de esta espera, se documentaron 10/10 pruebas de seguridad nuevas y 19/19 existentes de devoluciones. El informe de autorización documenta además 18/18 cumpleaños, 16/16 campañas y 1183/1183 de aplicación. **No se repitieron esas suites en esta revisión de solo lectura**; la evidencia nueva es la ejecución real de las tareas, la persistencia y los GET de Kommo.

## Impacto y bloqueos

| Elemento | Situación después de la corrección |
|---|---|
| 000911 | Devolución confirmada; no debe volver a reclamarla ni relanzar su solicitud |
| Actualizaciones Kommo | Etapa 11 y casilla de agradecimiento; campos de solicitud y respuesta correlacionados |
| Mensajes potenciales | Agradecimiento por automatización de Kommo (entrega no confirmada); solicitud de cumpleaños aceptada; posibles respuestas propias del bot, no certificadas en conversación |
| Otras devoluciones | Las nuevas posteriores al corte podrán entrar por operación normal; cola elegible vacía en esta revisión |
| Condiciones de bloqueo conservadas | Autenticación interna, habilitación/corte, identidad y número exactos, consentimiento acreditado, BAJA/OMITIR, exclusiones, reserva única y ausencia de reintento automático de resultados inciertos |
| Límites | Los disparadores adicionales de Kommo no fueron certificados; 202 no certifica recepción; la respuesta `27/11` requiere recogida y confirmación administrativa |

## Procedimiento de parada y reversión — no ejecutado

1. Con autorización, **pausar las tareas 6 y 5** para detener nuevas invocaciones automáticas. Esto no cancela una ejecución ya iniciada ni un bot aceptado por Kommo.
2. Deshabilitar tanto `kommo_devolucion_scheduler.habilitado` como `kommo_devolucion_automatica.habilitado`; para cumpleaños, tanto `kommo_cumpleanos_scheduler.habilitado` como `kommo_cumpleanos_automatica.habilitado`. Conservar el corte y las demás propiedades. La barrera automática de devoluciones se relee antes de los efectos remotos; **apagar solo su scheduler no garantiza detener el trabajo ya en curso**.
3. Verificar por lectura que no hay nuevos reclamos, cambios de etapa ni lanzamientos. Cualquier resultado incierto requiere revisión; no restablecer intentos ni estados a mano.
4. Para revertir la corrección, restaurar `verify_jwt=true` mediante el mecanismo permitido de configuración y redesplegar exclusivamente `kommo-process-devoluciones`. Esto vuelve a bloquear el cron no-JWT; no revierte los efectos ya confirmados.
5. No retirar la casilla ni mover el Lead de 000911 a su etapa anterior, no borrar evidencia ni relanzar su solicitud. La detención de un bot ya aceptado y la comprobación de sus mensajes son actuaciones separadas en Kommo.

## Pendientes para cierre funcional

- Revisar la conversación de Kommo del contacto 80614889 para confirmar qué mensajes salieron y su estado de entrega.
- Comprobar en una revisión posterior que `27/11` pasa a candidata con la correlación intacta; la confirmación de fecha corresponde al administrador.
- Diagnosticar la diferencia entre el timeout real de 5000 ms de la tarea 5 y los 55000 ms declarados, sin repetir ningún lanzamiento.

El rechazo de autenticación que motivó la incidencia queda técnicamente corregido. **No se declara completado todo el recorrido funcional de WhatsApp ni registrado el cumpleaños.**