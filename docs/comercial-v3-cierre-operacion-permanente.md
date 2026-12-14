# Comercial V3 — cierre técnico para operación permanente

Fecha: 14/12/2026. Autorización de implementación: Kevin Ramos.

## Estado

**Listo para importación manual del Salesbot y QA fuera de ventana. La operación permanente sigue apagada y requiere autorización de activación separada.**

- Migración aplicada: `drizzle/migrations/0037_comercial_v3_consentimiento_operacion.sql`.
- Funciones desplegadas: `kommo-cumpleanos-auto` y `kommo-cumpleanos-prueba`.
- Plantilla fija admitida por el procesador: **145931**; canal WhatsApp: **31554**.
- `kommo_cumpleanos_automatica.habilitado=false`.
- `kommo_cumpleanos_scheduler={"habilitado":false,"cron":"0 * * * *","timeout_milliseconds":55000}`.
- Devoluciones y su scheduler siguen apagados. No existe cron V3; el único job existente, `kommo-retry-queue`, no fue modificado.
- La autenticación de scheduling gestionado quedó sincronizada y el procesador acepta `authenticateCronRequest`; el token interno anterior queda solo por compatibilidad.
- La pestaña **Cumpleaños pendientes** y su confirmación administrativa no cambiaron. No se añadió otra interfaz ni otra tabla de consentimiento.

## Reglas instaladas

1. **Consentimiento exacto:** la última revisión del cliente debe ser `otorgado`, WhatsApp/promociones, con evidencia y coincidencia canónica con el teléfono actual. Una revocación posterior prevalece. No se infiere consentimiento de contratos, cumpleaños o conversaciones.
2. **BAJA:** cualquier BAJA existente para el mismo número canónico bloquea, incluso sin consentimiento previo. Un consentimiento posterior no elimina esa BAJA.
3. **OMITIR:** una solicitud `omitida` bloquea futuras solicitudes del cliente. Solo un nuevo consentimiento cuyo `ocurrido_at` sea posterior al cierre de OMITIR permite participar de nuevo, siempre que coincida con el número actual y no exista BAJA.
4. **Número y contacto:** cada solicitud nueva guarda `telefono_autorizado` canónico. La última barrera bloquea al cliente y exige que sigan coincidiendo su teléfono y `kommo_contact_id` con los de la solicitud.
5. **Última reserva:** `cumpleanos_solicitud_autorizar_bot` revalida consentimiento, BAJA, OMITIR, número, contacto, vigencia, ventana QA, control principal y scheduler antes de cambiar `preparada→bot_iniciado`. La ruta manual no puede ejecutar solicitudes de origen devolución.
6. **Duplicados e incertidumbre:** se conservan los índices/bloqueos por devolución, cliente y Lead, el Lead no reutilizable y la regla de nunca relanzar un resultado incierto. Dos autorizaciones concurrentes solo producen una reserva.
7. **Confirmación:** `registro_automatico=false`; toda fecha sigue siendo candidata hasta que un administrador la confirma, sin sobrescribir un cumpleaños existente.

La RPC usa el mismo bloqueo de BAJA de V5 y reserva el intento en una transacción. Como en cualquier llamada HTTP externa, queda un intervalo mínimo entre el commit y el POST que ninguna RPC puede eliminar; un apagado no cancela un POST aceptado ni un Salesbot ya iniciado.

## Verificación

- **18 pruebas Deno** del procesador: lanzamiento único, incertidumbre sin reintento, BAJA/revocación/OMITIR/cambio de teléfono en la última barrera, scheduler apagado y autenticación gestionada.
- **45 comprobaciones PostgreSQL aisladas:** reglas reales de normalización V5, consentimiento de otro número, reingreso posterior a OMITIR, bypass manual bloqueado, cambio de contacto bajo bloqueo, ventana vencida, privilegios service-only y cuatro carreras, incluida la doble autorización final.
- **1132 pruebas del aplicativo**, repetidas sobre la versión final: 90 archivos, 0 fallos.
- En vivo: 0 consentimientos, 1 BAJA y 5 solicitudes históricas; no se creó ninguna. Las **29 devoluciones excluidas** siguen en `revision_manual`, código `EXCLUSION_PERMANENTE`, 0 intentos. La devolución QA confirmada conserva sus 2 intentos.
- Invocación administrativa del procesador desplegado: HTTP 200, `{"ok":true,"activo":false,"motivo":"apagado"}`; no consultó Kommo.
- Permisos verificados: `authenticated` no puede ejecutar la elegibilidad ni la autorización final; `service_role` sí.

Las pruebas usan datos sintéticos aislados. No certifican consentimiento real, importación visual del Salesbot, recepción WhatsApp ni entrega por Meta.

## JSON definitivo para importación manual

Archivo: `docs/comercial-v3-salesbot-209417-propuesta.json` (entregado también como `Salesbot_V3_209417_definitivo.json`). SHA-256: `9fd0e33c80264801c0aa400d4ff833b2696b883ec8e28e4f5f9992168cfc0d66`.

El JSON conserva UUID 3914877→3914881, respuesta 3914879, DD/MM, OMITIR, tres cierres, errores internos, saltos y `conversation:false`. Paso 2: `send_message`, `template_id:145931`, `chat_sources:[{"id":31554}]`, contacto principal y error al paso 5. Los cierres quedan limitados al canal 31554.

**No fue importado ni guardado en Kommo.** Su validación es estructural y deriva el paso de plantilla del Salesbot V5 ya probado; falta la aceptación del editor V3 y el QA funcional.

## Pasos restantes para habilitación permanente

1. Un administrador importa manualmente el JSON en el Salesbot **209417**, revisa visualmente plantilla/canal/contacto y confirma que no existen disparadores independientes. Si Kommo normaliza el JSON, exportarlo y repetir la comparación antes de guardar.
2. Registrar por la interfaz V5 existente el consentimiento real y auditable del participante QA, para su número exacto. Para reingreso tras OMITIR, la participación expresa debe ser posterior a la omisión. No usar autorizaciones QA V5 como sustituto.
3. Con autorización separada, realizar **un solo QA fuera de la ventana de 24 horas**, con Lead y devolución nuevos. Usar alcance QA exacto, plantilla 145931/canal 31554 y scheduler apagado; ante incertidumbre, no repetir.
4. Confirmar recepción, UUID, captura y cierre; apagar el QA y comprobar nuevamente las 29 exclusiones.
5. Para activar: fijar `inicio_at` y el corte de devoluciones al instante autorizado, habilitar cumpleaños, habilitar `kommo_cumpleanos_scheduler` y crear mediante scheduling gestionado el job horario `0 * * * *` hacia `kommo-cumpleanos-auto` (máximo 24 llamadas diarias). Después habilitar devoluciones y su scheduler. Nunca usar el corte de preparación para procesar históricas.
6. Vigilar el primer caso real. Para apagar: deshabilitar scheduler y cumpleaños y pausar el job; para bloquear también llamadas manuales, `kommo_cumpleanos_automatica.habilitado=false` es obligatorio. Conservar histórico y no rearmar inciertos.

## Dictamen

**GO para la importación manual controlada y el QA consentido. NO-GO para operación permanente hasta completar esos pasos y recibir autorización expresa de activación.**
