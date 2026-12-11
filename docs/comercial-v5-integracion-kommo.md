# Comercial V5 — Integración de campañas con Kommo/WhatsApp (preparada, sin envíos)

Estado: **código y SQL preparados, NO aplicados ni desplegados**. Sin migración productiva, sin función desplegada, sin cron, sin mensajes, sin Leads ni etapas modificadas.

## 1. Auditoría de Kommo (solo lectura, 11/12/2026)
| Consulta | Resultado | Conclusión |
|---|---|---|
| `GET /api/v4/bots` | 200 | Salesbots listables; solo `settings.active`. |
| `GET /api/v4/sources` | 204 | Solo fuentes de la propia integración; no sirve para el canal. |
| `GET /api/v4/talks` | 200 | Canal WABA `source_id` **31554**; `is_read` refleja al operador, no al cliente. |
| `GET /api/v4/chats/templates` + `/{id}?with=reviews` | 200 | 10 plantillas; aprobación legible por canal. |
| `GET /api/v4/events?filter[type]=outgoing_chat_message` | 200 | Solo `id`, `origin`, `talk_id`; **sin estado de entrega, lectura ni error**. |

Plantillas WABA (canal 31554): aprobadas `ENVIO_CONTRATO_SALIDA_INMEDIATA` (138035, UTILITY), 138037 y 138039 (UTILITY), `ENVIO_CONTRATO_RESERVA` (138095, MARKETING), «Gracias por elegirnos» (141989, MARKETING). Sin revisión: 105847, 106015, 128489. **No existe una plantilla promocional de campaña**; ninguna existente debe reutilizarse para promociones.

Mecanismo soportado: `POST /api/v2/salesbot/run` con `entity_type: 1` (contacto) → no crea Leads ni cambia etapas. Respuesta asíncrona 202 sin seguimiento de ejecución. El paso «enviar mensaje» con `last_active` **no garantiza** el canal: el Salesbot de campaña debe usar el paso de **plantilla WABA aprobada** del canal 31554. No se usa la API de Meta, Make ni infraestructura paralela.

Limitaciones verificadas: (a) 202 = tarea aceptada, nunca entrega; (b) **entrega acreditada no es obtenible** por API (`ENTREGA_VERIFICABLE = false`); (c) no hay consulta de ejecuciones del bot ni acuse de parada; (d) un mensaje aceptado no puede cancelarse desde Lovable.

## 2. Modelo de procesamiento (`docs/comercial-v5/sql/02_campanas_ejecucion.sql`)
```text
borrador → en_revision → (preparar audiencia) → aprobada → programada → en_ejecucion ⇄ pausada → finalizada
   ↑ edición de contenido vuelve a borrador (nueva revisión; aprobación anterior inválida)      ↘ cancelada → archivada
```
- `campana_aprobaciones` (inmutable): revisión, huella de contenido, huella de audiencia, plantilla y su huella, promoción y versión. `_v5_aprobacion_vigente` recompara huellas.
- `campana_destinatarios` (privada, sin acceso desde el navegador): campaña, revisión, aprobación, cliente, contacto Kommo, teléfono, consentimiento, `idempotencia` única, estado (`pendiente, procesando, solicitud_aceptada, entrega_acreditada, error_definitivo, incierto, excluido, cancelado`), motivo, fechas y resultado. Únicos por cliente, contacto y teléfono por revisión.
- Elegibilidad individual `_v5_motivo_destinatario`: cliente activo, contacto Kommo, teléfono E.164 coincidente y no compartido, contacto no compartido, último consentimiento otorgado al mismo número y sin revocar, clasificación V2 vigente no excluida/revisión y segmento. Se reevalúa al preparar, al reclamar y justo antes del envío.
- `reclamar_destinatarios_v5` (solo service_role): `FOR UPDATE SKIP LOCKED`, lote ≤50, transacción corta; nunca reclama si la campaña no está en ejecución, sin aprobación vigente o sin el interruptor `campanas_envio_habilitado` (inexistente en producción).
- `confirmar_antes_de_envio_v5` → llamada a Kommo **fuera de transacción** → `registrar_resultado_v5` (cercado por token). Tras marcar «solicitado», cualquier fallo queda **incierto** y no se reintenta.
- Pausa/cancelación: dejan de reclamar; la confirmación previa devuelve a pendiente (pausa) o cancela (cancelación); lo ya aceptado por Kommo se conserva como evidencia.
- Aprobación exige plantilla, destinatarios habilitados y promoción activa, vigente y en la versión guardada.

Adaptador: `supabase/functions/_shared/campana-kommo.ts` (`ENVIO_CAMPANAS_HABILITADO = false`, clasificación de respuestas, validación de plantilla por canal/idioma/categoría/variables/texto). No hay función que lo invoque.

## 3. Pruebas
- PostgreSQL 16 aislado (`scripts/v5-pg-test/run.sh`): **69 comprobaciones** (33 previas + 36 nuevas): idempotencia, dos procesadores simultáneos disjuntos, revocación antes del envío, cambio de teléfono, contacto ausente/compartido, promoción inactiva/vencida/modificada, plantilla obligatoria, pausa y cancelación antes de la llamada, 202 = aceptada, resultado no reescribible, timeout → incierto sin reclamo, permisos y cola privada.
- Deno `tests/campana-kommo`: 9 pruebas (202, errores definitivos, timeout/red/5xx inciertos, 429, plantilla no aprobada/otro canal/idioma/categoría/variables/texto, adaptador sin llamadas).
- Vitest: 1012/1012 (incluye `campanasEjecucionV5.test.ts`).

## 4. Configuración pendiente en Kommo (propuesta, no creada)
1. Plantilla WABA MARKETING `es` para el canal 31554, texto aprobado por el administrador, variable solo `{{contact.name}}`, sin promoción hasta que el registro transaccional V4 y la promoción estén activos.
2. Salesbot «DJ - Campaña V5» sin disparadores: único paso «Enviar plantilla» (la anterior) al contacto principal; sin escribir campos, sin Leads ni etapas.
3. Autorización aparte para: migración `02`, función de procesamiento manual (sin cron) y clave `campanas_envio_habilitado`.

## 5. QA con contactos autorizados de Baltrek (tras autorización)
1. Registrar consentimiento con evidencia solo para los contactos QA autorizados.
2. Crear campaña con segmento restringido; pasar a revisión; preparar audiencia con solo esos clientes; comprobar exclusiones.
3. Aprobar con la plantilla nueva; programar; activar el interruptor solo durante la ventana QA; procesar manualmente un lote de 1.
4. Verificar en Kommo la recepción en el teléfono QA; en Lovable debe figurar «solicitud aceptada», nunca «entregada».
5. Pausar/cancelar y comprobar que no se reclaman más; apagar el interruptor.

## 6. Recursos reales de Kommo vinculados (lectura, 11/12/2026)
| Recurso | Verificado por API | Valor |
|---|---|---|
| Salesbot «DJ - Campañas promocionales V5» | `GET /api/v4/bots` | **ID 209475**, `regular`, editor visual, `settings.active=true` |
| Plantilla `dj_fidelizacion_clientes_v1` | `GET /chats/templates/145739?with=reviews` | **145739**, WABA, MARKETING, `es`, sin variables ni botones; review **approved** para la fuente **31554** |
| Salesbot V3 «DJ - Captura de cumpleaños V3» | `GET /api/v4/bots/209417` | `settings.active=true`, editor de código |

Vinculación: `supabase/functions/_shared/campana-config.ts` (`CAMPANA_SALESBOT_ID`, `CAMPANA_PLANTILLA_ID`, `CAMPANA_SOURCE_ID`, texto aprobado exacto). `validarPlantilla` acepta la respuesta real y bloquea cualquier edición del texto.

**No verificable por API** (la API de bots solo devuelve id, nombre, tipo y `settings.active`; `?with=` se ignora y `/bots/{id}/triggers` da 404): pasos del bot, uso del handler, destinatario, plantilla interna, canal y disparadores — tampoco para el bot V3. Queda como evidencia la revisión visual de Baltrek (sin disparadores, 0 lanzamientos/sesiones). `active=true` en Kommo significa «habilitado para ser lanzado», no que tenga disparadores.

Compatibilidad del lanzamiento: `POST /api/v2/salesbot/run` con `entity_type: 1` (contacto) es el formato documentado. El paso de envío debe ser la plantilla WABA sobre el contacto principal; Kommo no documenta formalmente el comportamiento de `send_message`/plantilla cuando la entidad es un contacto sin Lead ni conversación abierta. **Bloqueo:** se confirma solo con el primer envío QA a un contacto autorizado.

## 7. Respuestas «BAJA» (preparado, no aplicado)
- `_shared/campana-baja.ts`: `baja` solo para respuesta inequívoca (BAJA, DAR DE BAJA, STOP, NO MÁS…); una frase que menciona «baja» queda en `revision` para un administrador; nunca otorga consentimiento.
- `docs/comercial-v5/sql/03_baja_consentimiento.sql`: RPC `revocar_por_baja_v5` solo `service_role`, idempotente por id de mensaje (`consentimiento_bajas_v5`), revoca el último consentimiento otorgado de **todo** cliente con ese número (número compartido incluido), origen `KOMMO_BAJA`. La cola V5 ya reevalúa el consentimiento justo antes de cada envío.
- Pendiente: conectar en el procesador inbound (`kommo-process-inbound`) al recibir un mensaje entrante del contacto; requiere autorización aparte.

## 8. Procesamiento manual de un único contacto QA
`_shared/campana-procesar-manual.ts` (no invocado): exige administrador, lista QA privada con **exactamente un** contacto igual al solicitado (fail-closed), reclama lote 1, libera cualquier destinatario ajeno, confirma antes del envío, lanza el bot 209475 y registra. Contacto QA previsto: Kevin RB, contacto **76347399** (+51964611716), con consentimiento previo registrado con evidencia.

## 9. Migraciones pendientes y procedimiento de despliegue
Aplicada: `0026` (almacenamiento y consentimiento). Pendientes, en este orden:
1. `0027_comercial_v5_02_campanas_ejecucion` ← `docs/comercial-v5/sql/02_campanas_ejecucion.sql`.
2. `0028_comercial_v5_03_baja_consentimiento` ← `docs/comercial-v5/sql/03_baja_consentimiento.sql`.

Procedimiento: (a) línea base de huellas (clientes, contratos, alquileres, pagos, cumpleaños, promociones, consentimientos, cron); (b) arnés aislado `scripts/v5-pg-test/run.sh` en verde; (c) aplicar 0027 y 0028 con el archivo idéntico byte a byte; (d) verificar huellas, RLS, que `campanas_envio_habilitado` no existe y que no hay cron nuevo; (e) desplegar la función manual solo con autorización; (f) QA con un contacto (sección 5); (g) apagar el interruptor al terminar.

Pruebas de esta etapa: PostgreSQL aislado 78 comprobaciones (incluye 10 de BAJA), Deno 15 (6 nuevas).

## 10. Despliegue controlado (11/12/2026, desde 722579b)
- **Línea base = después** (MD5 por fila): clientes 475 `6d65a432…`, contratos 822 `185f8a85…`, alquileres 1013 `284a4a85…`, pagos 655 `418677ea…`, cumpleaños 3 `b859a7af…`, promociones 1 `5d077cc1…`, consentimientos 0, config 4 claves `596f97d4…` (sin `campanas_*`), cron 1 `893a3670…`. Campaña existente: 1, archivada (QA de persistencia), compatible con el nuevo CHECK.
- Arnés aislado en verde antes de aplicar. Aplicadas byte a byte: `0027_comercial_v5_02_campanas_ejecucion` (SHA-256 `b51b4cad…8fff7`) y `0028_comercial_v5_03_baja_consentimiento` (`912bfa28…c0cf`).
- Verificado: RLS activa en `campana_aprobaciones` (1 política admin), `campana_destinatarios` y `consentimiento_bajas_v5` (0 políticas, sin grants a anon/authenticated); `reclamar/confirmar/registrar_resultado_v5` y `revocar_por_baja_v5` sin EXECUTE para authenticated/anon. 0 filas nuevas; `campanas_envio_habilitado` no existe; cron sin cambios.
- Función desplegada `kommo-campana-manual` (sin cron): exige sesión, admin + personal activo, `confirmo_destinatario`, alcance privado `campanas_qa_alcance` = `{"campana_id","kommo_contact_id","expira_at"}` (exactamente esas claves, vigencia ≤48 h; ausente/inválido ⇒ cerrado), audiencia de la revisión vigente con **un único** destinatario no excluido igual al contacto, y estado `pendiente`. Reclama 1 con SKIP LOCKED; dos llamadas simultáneas no pueden reclamar la misma fila y una fila aceptada/incierta nunca se reclama de nuevo (`YA_PROCESADO`). Llamada sin sesión → 401 comprobado. El interruptor de código `ENVIO_CAMPANAS_HABILITADO` sigue en `false`.
- **BAJA:** la recepción existente de Kommo (`kommo-inbound`) solo recibe cambios de etapa de Leads, no mensajes; y `GET /api/v4/events` no da texto ni remitente verificable (limitación V3). Por tanto **no se automatiza** la revocación. Procedimiento: el operador que ve «BAJA» en el chat de Kommo abre la ficha del cliente → Consentimiento promocional → «Registrar revocación», con evidencia «RESPUESTA BAJA EN CHAT KOMMO <fecha/hora>, CONVERSACIÓN <id>». La cola revalida el consentimiento antes de cada envío. `revocar_por_baja_v5` queda instalada para cuando exista una fuente de mensajes acreditada.
- Pruebas: Vitest 1012/1012, PostgreSQL aislado 78/78, Deno conector 16/16.

### Bloqueo antes del primer envío
La app aún **no tiene botones** para: pasar la campaña a revisión, preparar la audiencia, aprobar con la plantilla, programar/ejecutar y llamar a `kommo-campana-manual`. Esas RPC exigen una sesión de administrador, por lo que no pueden ejecutarse desde el agente. Se necesita autorizar esa pantalla (o una vía equivalente) antes del QA.

### Pasos exactos del QA (cuando se autorice)
1. Con autorización de Kevin: en su ficha (72696484), registrar otorgamiento al +51964611716, origen «AUTORIZACIÓN QA BALTREK», evidencia con fecha, texto versión `dj_fidelizacion_clientes_v1`.
2. Crear campaña «QA V5 KEVIN» sin promoción, plantilla `DJ_FIDELIZACION_CLIENTES_V1`; pasar a revisión.
3. Preparar audiencia solo con Kevin; comprobar 1 habilitado y 0 excluidos ajenos.
4. Aprobar con plantilla 145739 y su huella; agente crea `campanas_qa_alcance` (campaña + 76347399 + vigencia 2 h) y `campanas_envio_habilitado='true'`; publicar el código con `ENVIO_CAMPANAS_HABILITADO=true`; programar y pasar a ejecución; un administrador llama una vez a `kommo-campana-manual`.
5. Resultado esperado: `solicitud_aceptada` (nunca «entregada»); confirmar recepción en el WhatsApp de Kevin y en la conversación de Kommo.
6. Kevin responde BAJA.
7. Operador registra la revocación (procedimiento BAJA); una segunda llamada debe devolver `YA_PROCESADO` y una nueva campaña debe excluirlo con motivo `revocado`.
8. Borrar `campanas_envio_habilitado` y `campanas_qa_alcance`, volver el interruptor de código a `false`, finalizar y archivar la campaña QA.

## 11. Interfaz administrativa de ciclo y QA (sin migraciones)

- «Gestionar» en Campañas abre `CampanaCicloPanel`: estado, versión, plantilla 145739, promoción, aprobación de la versión vigente, audiencia (cumplen filtros, consentimientos, preparados, excluidos, motivos) e indicadores por estado de destinatario.
- Acciones según estado (`src/lib/comercial/campanasCiclo.ts`, espejo de `transicion_campana_v5`/`guardar_campana_v5`; el servidor vuelve a decidir): pasar a revisión, volver a borrador, preparar audiencia (`preparar_destinatarios_v5` con los IDs que cumplen filtros; el servidor revalida y excluye), aprobar (`aprobar_campana_v5` con plantilla 145739 y SHA-256 del texto aprobado), pausar, cancelar, archivar. Editar fuera de borrador devuelve a borrador e invalida aprobación y audiencia.
- `EJECUCION_GENERAL_UI_HABILITADA = false` (programar/ejecutar/reanudar) y `ENVIO_QA_UI_HABILITADO = false` (botón «Envío controlado QA»). El navegador nunca escribe cola, interruptores ni `campanas_qa_alcance`.
- Envío QA: diálogo con resumen + casilla de confirmación; llamada única por campaña (doble clic comparte la solicitud); error de red ⇒ «incierto», sin reintento; 202 ⇒ «aceptada por Kommo», nunca entrega.
- Ficha: «Preparar autorización limitada a una prueba» (origen `AUTORIZACION QA PRUEBA UNICA`, texto `QA-PRUEBA-UNICA`), marcada en el historial como solo prueba. **Limitación**: el servidor la guarda como `otorgado`; distinguirla de un consentimiento comercial requeriría una migración (no aplicada). Debe revocarse al terminar la prueba. Números compartidos nunca reciben envíos. BAJA sigue siendo revisión administrativa.

### Procedimiento exacto del primer QA (requiere autorización posterior)
1. Admin: ficha de Kevin RB (72696484) → autorización limitada a una prueba, teléfono +51964611716, evidencia de la autorización de Baltrek.
2. Crear campaña con segmentos/meses que incluyan a Kevin; Gestionar → Pasar a revisión → Preparar audiencia; verificar exactamente 1 destinatario pendiente (si hay más, editar filtros: la función exige exclusividad).
3. Aprobar campaña.
4. (Autorización) Cambiar a `true` ambos flags de UI, crear `campanas_qa_alcance` (campaña, 76347399, ≤48 h) y `campanas_envio_habilitado`; programar y ejecutar.
5. Envío controlado QA → confirmar → registrar resultado. Apagar interruptores, cancelar/finalizar campaña, revocar la autorización de prueba.

## 12. Cierre técnico: autorización QA separada (PREPARADO, NO APLICADO)

Esta sección sustituye el antiguo marcador de consentimiento descrito en las secciones 5, 8, 10 y 11. **No se registró la autorización de Kevin ni ningún otro dato.**

### Modelo y reglas
- Migración propuesta **0029**, contenido exacto en `docs/comercial-v5/sql/04_autorizaciones_qa.sql`. Nueva tabla privada `campana_qa_autorizaciones`, sin acceso directo de `anon`/`authenticated`; el historial se consulta mediante RPC de administrador activo.
- Cada autorización liga cliente, contacto Kommo, teléfono E.164, campaña+revisión, evidencia, responsable, otorgamiento y vencimiento ≤48 h. No inserta, reemplaza ni modifica `consentimientos_promocionales`.
- `registrar_autorizacion_qa_v5` comprueba identidad actual, número/contacto no compartidos, ausencia de BAJA, audiencia aún no preparada y una única QA activa. También crea/actualiza el alcance privado `campanas_qa_alcance`; no toca el interruptor de envío.
- Una campaña+revisión con QA solo admite ese destinatario. La cola guarda `qa_autorizacion_id` y `consentimiento_id=NULL`; `_v5_motivo_destinatario` comercial nunca acepta QA como consentimiento.
- Vencimiento calculado por `expira_at`, sin cron. Cambio de campaña, revisión, contacto o teléfono bloquea. Revocación administrativa cierra la autorización y su alcance.
- `confirmar_antes_de_envio_v5` bloquea fila y QA, revalida y marca `consumida` **inmediatamente antes** de la única llamada externa. Una segunda confirmación devuelve falso. Aceptado, error, 429 o incierto no reabren la QA; un resultado incierto nunca se reintenta.
- La huella de audiencia incorpora el vínculo QA. Esto invalida aprobaciones antiguas por seguridad; producción tiene **0 aprobaciones y 0 destinatarios**, por lo que no hay aprobaciones existentes afectadas.

### BAJA administrativa
`registrar_baja_administrativa_v5` exige administrador, referencia única, teléfono, fecha no futura y evidencia. Revoca el último consentimiento otorgado de **todas** las fichas con ese número y todas las QA vigentes del número, con historial e idempotencia. También impide otorgar nuevas QA a ese número. La lectura del mensaje sigue siendo manual: no se automatiza inbound ni se modifica Kommo. La RPC service_role previa conserva su contrato y usa el mismo núcleo.

### Interfaz preparada
La ficha separa «Consentimiento promocional», «Autorización exclusiva de QA», su historial (`vigente/vencida/consumida/revocada`) y «BAJA verificada administrativamente». `AUTORIZACION_QA_HABILITADA=false` hasta instalar 0029: formularios e historial nuevos no llaman a las RPC ni registran nada. La programación, ejecución general y envío QA siguen apagados (`EJECUCION_GENERAL_UI_HABILITADA=false`, `ENVIO_QA_UI_HABILITADA=false`, `ENVIO_CAMPANAS_HABILITADO=false`).

### Verificación y producción
- Producción, solo lectura: **0 consentimientos comerciales**, **0 registros con marcadores QA**, tabla QA inexistente, 0 aprobaciones y 0 destinatarios. No hay nada que reclasificar ni backfill.
- PostgreSQL 16 efímero: **127 comprobaciones PASS**, incluidos QA sin consentimiento, exclusión comercial, vencimiento, consumo único, incierto/429 sin reintento, cambio de versión/teléfono, revocación, dos sesiones concurrentes, preservación de consentimientos, permisos, BAJA compartida y ausencia de HTTP/cron.
- Aplicación: **1051/1051** pruebas en 82 archivos; conector Edge: suite completa en verde. Compilación automática: build OK.
- Revisión visual con sesión administrativa: ficha real de ALEXIS CASAS, tres secciones visibles, botones QA/BAJA deshabilitados, sin errores de pantalla ni RPC de modificación. No se abrió ni ejecutó un envío.

### Informe GO/NO-GO y despliegue conjunto
**GO técnico** para solicitar autorización de instalación y publicación conjunta con la interfaz de `d49b20f`. **NO-GO para registrar Kevin, enviar mensajes o activar ejecución**: requieren autorizaciones y ventana QA separadas; la compatibilidad real del Salesbot sobre contacto sigue pendiente del primer envío autorizado.

Secuencia propuesta tras autorización expresa:
1. Repetir arnés y línea base; aplicar **0029** byte a byte desde `04_autorizaciones_qa.sql` (SHA-256 `4ce3cfd2ac8c25464ea0697ef8a3bdaf6c5e8a4afe5e8d34544234dff247c761`).
2. Verificar huellas históricas, RLS/grants, 0 filas nuevas, ausencia de `campanas_envio_habilitado` y cron sin cambios.
3. Cambiar `AUTORIZACION_QA_HABILITADA` a `true`, ejecutar suite y publicar conjuntamente esta corrección y `d49b20f`. No requiere redesplegar `kommo-campana-manual`: consume las RPC actualizadas.
4. Repetir revisión visual y comprobar que envíos/ejecución siguen apagados. La autorización de Kevin, la activación temporal de interruptores y el envío quedan para una autorización posterior específica.
