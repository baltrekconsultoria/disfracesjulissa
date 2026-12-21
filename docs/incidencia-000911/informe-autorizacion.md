# Incidencia Comercial V3 — contrato 000911: informe para autorización

Fecha: 21/12/2026, 17:26–17:40 UTC (12:26–12:40 Lima). Versión del repositorio auditada: `b41200f` (incluye `b51c00c`).
Durante este trabajo **no** se desplegó nada, no se ejecutó ningún procesador, no se modificaron datos, tareas ni Kommo, y no se envió ningún mensaje. Solo lecturas.

## 1. Verificaciones productivas (solo lectura)

| # | Verificación | Resultado | Evidencia |
|---|---|---|---|
| 1 | Origen del HTTP 401 | **Pasarela**, no la función | 24 de 24 respuestas a la tarea 6 (11:32–17:17 UTC): `{"code":"UNAUTHORIZED_INVALID_JWT_FORMAT","message":"Invalid JWT"}`. Ese texto no existe en el código; la función responde `{success:false,message}`. La función no tiene ningún registro de arranque ni de ejecución. La tabla de ejecuciones del scheduler tiene **una sola fila**, manual, del 15/12 00:02:52 UTC: ninguna ejecución programada llegó a entrar desde la activación. |
| 2 | Credencial que envía la tarea 6 | Credencial administrada tipo «Bearer», **no es un JWT** | La tarea 6 es del tipo administrado (destino `kommo-process-devoluciones`, cuerpo `{}`), igual que la tarea 5. La plataforma no permite leer sus encabezados. El código de rechazo «formato de JWT inválido» demuestra que llega un Bearer que no tiene forma de JWT. La tarea 5, del mismo tipo, es aceptada cada hora por la misma validación interna. |
| 3 | Credencial configurada en la función | Presente | `LOVABLE_CRON_SECRET` existe entre los secretos (valor no leído). `LOVABLE_CRON_SECRET_PREVIOUS` no existe (no hay rotación en curso). El token heredado `kommo_cron_token` existe en la configuración privada. |
| 4 | `kommo_devolucion_scheduler.habilitado` | `true` | Cron `2-59/15 * * * *`, `max_run_seconds` 600. Sin cambios desde 15/12 00:01:23 UTC. |
| 5 | `kommo_devolucion_automatica` | `habilitado: true` | Corte `2026-12-15T00:01:09.409845Z`; embudo 12309759; destino 95238183 («11. Devolución»); origen permitido solo 95238179 («10. Disfraz Entregado/RECIBÍ»); casilla 3914317. Sin cambios desde 15/12 00:01:23 UTC. |
| 6 | Pendientes y elegibles tras el corte | **1** | `090d37c6-e9b1-44a5-ac72-e1ccfc3364fb`, contrato 000911, Lead 66245203, `pendiente`, 0 intentos, recepción 17/12 22:40:34 UTC. Estados `error`, `procesando` o `verificacion_pendiente`: 0. Pendientes anteriores al corte: 0. |
| 7 | Kommo | Coherente | Lead 66245203: embudo correcto, etapa 10, abierto, referencia «000911», sin casilla de agradecimiento ni campos de cumpleaños, sin cambios desde 17/12 22:37:05 UTC. Contacto 80614889: principal y único, un solo teléfono móvil (+519…077), un solo Lead. |
| 8 | Ciclos de `kommo-cumpleanos-auto` | 6 de 6 con HTTP 200 (11:51–16:51 UTC) | Todos `modo: operativo`, `nueva: sin_devolucion_elegible`. Solo se conservan unas 6 horas de respuestas. |
| 9 | Tarea para `kommo-process-inbound` | **No existe** | Solo hay tres tareas: 1 (`kommo-retry-queue`), 5 y 6. No hay control continuo de inbound en la configuración; el piloto está deshabilitado y consumido. Eventos: 3.425 ignorados, 5 procesados (último 23/10), 0 pendientes. |
| 10 | Efectos externos al reactivar | Ver sección 2 | |

Las 29 exclusiones históricas siguen en `revision_manual`, todas con última modificación 14/12 22:37:03 UTC.

## 2. Qué se procesaría

**Exactamente un registro: contrato 000911** (fila `090d37c6-…`), en la primera ejecución posterior al despliegue (minutos :02, :17, :32 o :47).

| Momento | Efecto |
|---|---|
| Primera ejecución | Lead 66245203: se marca la casilla 3914317 y la etapa pasa de 10 a 11. Kommo envía el agradecimiento por WhatsApp (automatización propia de Kommo). |
| Minuto :51 siguiente | Solicitud de cumpleaños (plantilla 145931, bot 209417), **probable**: el cliente tiene una autorización «otorgada» en la firma de su contrato digital (17/12), sin BAJA, sin cumpleaños y sin solicitud previa. |
| Después | Si el cliente responde, la respuesta del bot. |

Total: hasta 2 mensajes iniciados por el sistema a un único número. Contratos 000909 y 000910 (activos) se procesarán cuando se registre su devolución, igual que toda devolución nueva. No se tocan las 29 exclusiones, 000906 (ya confirmado) ni 000908 (en revisión manual).

## 3. Corrección preparada (sin instalar)

Carpeta `docs/incidencia-000911/preparado/`:

- `correccion.patch`: `verify_jwt = false` solo para `kommo-process-devoluciones`; regla de autenticación del scheduler actualizada en la guía de funciones; comentario obsoleto de una prueba corregido. Comprobado que encaja sin conflictos.
- `seguridad_test.ts`: 10 pruebas nuevas.

**Requiere ambos**: un cambio de configuración (una línea) y el redespliegue de esa única función. No cambia el código de la función ni la base de datos. Se dejó fuera de la carpeta de funciones a propósito: guardar ese cambio allí lo desplegaría automáticamente.

## 4. Pruebas

| Conjunto | Resultado |
|---|---|
| Seguridad nueva (10) | 10 de 10 |
| Devoluciones existentes | 19 de 19 |
| Cumpleaños automático | 18 de 18 |
| Campañas Kommo | 16 de 16 |
| Regresión de la aplicación | 1.183 de 1.183 (94 archivos) |

Las pruebas nuevas cubren: 13 formas de credencial inválida (401); secreto administrado ausente (401); token heredado ausente o vacío (401); secreto anterior válido solo si está configurado; sesión válida sin permiso (403); operador sin rol de administrador que intenta dirigir una devolución (403); métodos no admitidos y diagnóstico anónimo; tarea programada que intenta elegir una devolución (400). En cada rechazo se comprueba que no hubo lectura de configuración, turno, reclamo, escritura ni llamada a Kommo. Duplicados: dos ejecuciones seguidas y tres simultáneas producen un único cambio de etapa.

Comprobación de sensibilidad: al aceptar a propósito una credencial ajena, la prueba falla.

## 5. Riesgos residuales

1. **Encabezados de la tarea 6 no legibles.** La aceptación tras el cambio es una inferencia fuerte, no una prueba directa. Si fuera rechazada, la función devuelve 401 sin efectos y todo queda como hoy.
2. **Disparadores de Kommo en la etapa 11 no listables.** Se conoce el agradecimiento; no puede descartarse otro.
3. **Agradecimiento fuera de la ventana de 24 horas.** La devolución fue el 17/12; el mensaje podría no entregarse.
4. **Elegibilidad de cumpleaños no evaluable desde aquí.** La regla interna no es ejecutable en modo lectura; los datos indican que el cliente sí la cumple.
5. **La función queda alcanzable sin verificación de la pasarela.** Toda la protección pasa al código, cubierta por las pruebas nuevas.
6. **Exclusión de simultáneos probada con base simulada.** En producción la garantiza el turno de la base de datos (bloqueo de fila y vencimiento a los 600 s), revisado en lectura, no ejercitado.
7. **Historial corto.** Solo hay 6 horas de respuestas HTTP; que el rechazo data del 15/12 se apoya en la tabla de ejecuciones.
8. **Un mensaje aceptado por Kommo no se puede retirar.**

## 6. Supervisión del contrato 000911

1. Anotar la hora del despliegue y el minuto de la primera ejecución.
2. Tras esa ejecución: respuesta 200 con `processed: 1`; fila en `etapa_confirmada`, 1 intento; una ejecución nueva «completado, automático»; Lead en etapa 11 con la casilla marcada.
3. Confirmar en la conversación de Kommo si salió el agradecimiento.
4. En el minuto :51: resultado del ciclo de cumpleaños y, si corresponde, una única solicitud con bot iniciado.
5. Ejecuciones siguientes: `processed: 0`. Las 29 exclusiones sin cambios.
6. Si la fila queda en `error`, `verificacion_pendiente` o `revision_manual`: no reintentar a mano; parar y revisar.

## 7. Parada y reversión

- **Devoluciones:** `kommo_devolucion_scheduler.habilitado = false`. La ejecución siguiente no toma nada; una en curso relee el control antes de cambiar la etapa, retira la casilla y deja la fila pendiente.
- **Cumpleaños:** `kommo_cumpleanos_scheduler.habilitado = false`.
- **Alternativa:** pausar las tareas 6 y 5.
- **Reversión:** volver a `verify_jwt = true` y redesplegar la función; queda como hoy.
- **Excluir 000911 antes de desplegar:** pasar su fila a `revision_manual`.

## 8. Dictamen

**GO técnico para desplegar la corrección**, condicionado a la autorización expresa y a aceptar que el cliente del contrato 000911 recibirá mensajes reales de WhatsApp (riesgos 2, 3 y 8). Sin esa aceptación: **NO-GO** hasta excluir antes el 000911.
