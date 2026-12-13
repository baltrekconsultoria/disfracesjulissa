# Comercial V5 — Integración de campañas con Kommo/WhatsApp

Estado actual: **0026–0029 aplicadas; administración de campañas y autorizaciones QA separadas habilitada; ejecución y envíos apagados**. Sin cron nuevo, sin mensajes, sin Leads ni etapas modificadas. Las secciones históricas conservan el estado de cada etapa; la sección 13 sustituye los procedimientos QA anteriores.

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

## 13. Despliegue controlado de 0029 e interfaz administrativa (11/12/2026)

**Versión de aplicación publicada:** `82248dfa4745b8b261b748e01e4cf62d7659f8e7` (`82248df`), que incluye `eec226e` y la interfaz `d49b20f`. El publicador confirmó `published_at=2026-12-11T20:46:50.529821Z` y `published_commit_sha=82248dfa4745b8b261b748e01e4cf62d7659f8e7` para `https://disfracesjulissa.lovable.app`; la URL respondió HTTP 200. Los commits documentales posteriores no requieren otra publicación.

### Compatibilidad y aplicación
- Antes de aplicar: tabla QA, sus cuatro RPC administrativas y las columnas nuevas estaban ausentes; historial Drizzle consistente; 0 consentimientos, aprobaciones, destinatarios y bajas. La campaña archivada existente era compatible.
- Arnés PostgreSQL 16 aislado: **127 comprobaciones PASS**. SHA-256 del SQL preparado y del aplicado: `4ce3cfd2ac8c25464ea0697ef8a3bdaf6c5e8a4afe5e8d34544234dff247c761` (idénticos).
- Se aplicó exclusivamente `0029_comercial_v5_04_autorizaciones_qa.sql`. No se aplicó ninguna otra migración.
- `fad0289..eec226e` no cambia Edge Functions: **no fue necesario redesplegarlas**. La función manual instalada consume las RPC actualizadas; una llamada sin sesión válida respondió 401 `NO_AUTENTICADO`, sin procesar nada.

### Integridad antes/después (conteo y MD5 de filas, idénticos)
| Datos | Filas | Huella |
|---|---:|---|
| Clientes | 475 | `46ba4c7343baf33025e2282a83eb1769` |
| Contratos | 822 | `a02ca29dde5c2f7cb97cfd9faf9ec8ea` |
| Alquileres | 1013 | `a3f643c95bfd79c3d96b0a538876f8a8` |
| Pagos | 655 | `a5abe08beada302f72e1fcb384cc573f` |
| Cumpleaños | 3 | `c14e433fff25b38c7b21e468a6d28b28` |
| Promociones | 1 | `3716adc2958db883bf1db7115be3c593` |
| Campañas | 1 | `ab9960f284645c430a79808bc64d092d` |
| Configuración interna | 4 | `97659ddf0d7f459713821e9ceb7191ee` |
| Tareas programadas | 1 | `848e632213035193c291f3aa134d09b9` |

Consentimientos, autorizaciones QA, destinatarios, aprobaciones y bajas permanecieron en **0**. No se crearon contratos, Leads, campañas, consentimientos, autorizaciones QA ni destinatarios.

### Permisos y separación verificados en producción
- `campana_qa_autorizaciones`: RLS activa, cero políticas y sin privilegios directos para `anon`/`authenticated`; historial solo mediante RPC administrativa. La cola y el historial de BAJA conservan el mismo cierre.
- `registrar/listar/revocar_autorizacion_qa_v5` y `registrar_baja_administrativa_v5`: ejecutables por `authenticated`, pero `_v5_exigir_admin` exige administrador activo; `anon` no puede ejecutarlas.
- `reclamar/confirmar/registrar_resultado_v5`, `revocar_por_baja_v5` y helpers QA: sin EXECUTE para `anon`/`authenticated`; servicio solamente.
- Una QA crea destinatarios con `qa_autorizacion_id` y `consentimiento_id=NULL`; los antiguos marcadores QA se rechazan como consentimiento comercial. BAJA revoca ambos historiales por número sin crear consentimientos.

### Interruptores y pruebas posteriores
- `AUTORIZACION_QA_HABILITADA=true`: habilita únicamente registro/historial QA y BAJA administrativa.
- `EJECUCION_GENERAL_UI_HABILITADA=false`, `ENVIO_QA_UI_HABILITADO=false`, `ENVIO_CAMPANAS_HABILITADO=false`, `CREACION_TRANSACCIONAL_HABILITADA=false`.
- No existen `campanas_envio_habilitado` ni `campanas_qa_alcance`; no se añadió cron. La automatización de devoluciones sigue apagada y V3 no acredita procedencia automática. La promoción CUMPLEAÑOS permanece inactiva en versión 1.
- Aplicación: **1051/1051 pruebas en 82 archivos**; compilación automática OK. Escaneo de seguridad básico actualizado sin hallazgos.
- Revisión visual administrativa de solo lectura: ficha de Kevin con «Autorización exclusiva de QA», «NO ES CONSENTIMIENTO COMERCIAL» y «Sin autorizaciones QA registradas»; Campañas muestra «ENVÍOS DESHABILITADOS». Sin errores de pantalla ni llamadas de modificación (las RPC de consulta usan POST de solo lectura). No se pulsó registrar, aprobar, ejecutar ni enviar.

### Primer QA desde la interfaz (requiere autorización posterior; no ejecutado)
1. **Crear el borrador:** Clientes y promociones → Campañas → Nueva campaña. Nombre «QA V5 KEVIN», sin promoción y filtros comerciales que reduzcan «Cumplen los filtros» a **1**. Guardar borrador. Si no se puede aislar a Kevin, detenerse.
2. **Registrar solo la autorización QA:** Clasificación de cartera → buscar documento **72696484** → ficha de Kevin → «Autorización exclusiva de QA». Seleccionar esa campaña/versión; contacto **76347399**; teléfono **+51964611716**; evidencia de la autorización de Baltrek; otorgamiento y vencimiento ISO 8601 con zona, máximo 48 h. Pulsar «Registrar autorización exclusiva de QA». **No usar «Consentimiento promocional» para esta prueba.**
3. **Preparar:** Campañas → Gestionar → Pasar a revisión → Preparar audiencia. Debe quedar exactamente **1 destinatario pendiente**, vinculado a la QA, sin consentimiento comercial y sin ningún otro destinatario. Si el servidor informa `QA_AUDIENCIA_NO_EXCLUSIVA`, volver a borrador y corregir filtros; no continuar.
4. **Aprobar:** pulsar «Aprobar campaña». Esto liga versión, audiencia y plantilla 145739, pero **no programa ni envía**. Aquí termina lo habilitado actualmente.
5. **Ventana técnica separada:** solicitar autorización expresa para habilitar temporalmente ejecución y envío. En esa intervención se activarán las dos barreras de envío y los controles de interfaz, y se publicará esa versión temporal; no basta con aprobar la campaña.
6. **Única solicitud:** ya en la ventana autorizada, Gestionar → Programar → Ejecutar → Envío controlado QA → marcar la confirmación del destinatario → «Solicitar envío» **una sola vez**. El resultado esperado es «solicitud aceptada», nunca «entregada». Un error de red o resultado incierto no se reintenta y exige conciliación.
7. **Cierre:** comprobar manualmente WhatsApp/Kommo; apagar inmediatamente las barreras temporales. Si la QA quedó vigente, revocarla desde la ficha; si se consumió, conservar ese cierre. Finalizar/archivar la campaña. Si Kevin responde BAJA, registrarla en «BAJA verificada administrativamente» con conversación, fecha y evidencia.

## 14. Diagnóstico QA_IDENTIDAD (11/12/2026, sin cambios productivos)

### Condición exacta y causa confirmada
La función instalada `registrar_autorizacion_qa_v5` coincide con 0029 y rechaza cuando no encuentra el cliente, está archivado, su Contact ID difiere o su teléfono **literal** difiere del indicado:
```sql
IF NOT FOUND OR NOT c.activo
 OR c.kommo_contact_id IS DISTINCT FROM p_contacto
 OR c.telefono IS DISTINCT FROM p_telefono
THEN RAISE EXCEPTION 'QA_IDENTIDAD'; END IF;
```
Cliente `41872a92-8369-403a-9fee-2b21cfae66b6`, KEVIN RAMOS BONIFACIO, DNI 72696484, activo, Contact ID 76347399. Guarda `964611716`; se indicó `+51964611716`. El Contact ID coincide y ambos teléfonos normalizan a **+51964611716** con la función vigente `normalizarTelefonoE164`. La única condición falsa de identidad en este caso es la igualdad literal del teléfono. Es un defecto de compatibilidad con datos históricos, no una vinculación faltante ni un número realmente diferente.

Kommo, solo GET: contacto 76347399, nombre «Kevin RB», teléfono +51964611716. El Lead 63347479 se llama «Contrato N° 000462 — KEVIN RAMOS BONIFACIO» y relaciona ese contacto como principal. El contacto leído **no expone un campo de documento**: no se afirma una verificación independiente del DNI en Kommo. No hay otra ficha activa con ese contacto o las variantes peruanas de ese teléfono.

### Campaña y fechas
`QA V5 KEVIN`, ID `3f2629f3-02ff-409a-9580-865785a4929c`, revisión 1, borrador, segmentos `[vip]`, meses `[10]`, sin promoción. Consulta administrativa real desde la aplicación: **solo Kevin** cumple los filtros, VIP con 9 contratos válidos y cumpleaños local 08/10. No se modifica el cumpleaños ni se infiere una fecha nueva de la respuesta histórica del bot.

Otorgamiento 2026-12-11T15:50:00-05:00; vencimiento 2026-12-12T23:59:00-05:00: **32 horas y 9 minutos**, dentro de 48 horas. La prueba con reloj fijo a las 20:57 UTC confirma que no son la causa del rechazo.

### Brecha de pruebas y cambio acotado
Las fixtures SQL de registro usaban teléfonos E.164 ya coincidentes. El caso de cambio de teléfono probaba un número realmente distinto después de registrar QA, no un formato histórico equivalente al registrar. Las pruebas del adaptador usan RPC simuladas y no ejecutan esa comparación SQL. Además, sus fechas fijas dependían del reloj real y vencieron durante esta revisión: ahora se congela el reloj en cada prueba.

Se sustituye únicamente el error `QA_IDENTIDAD` del registro por una explicación administrativa en el adaptador, manteniendo el código servidor y el rechazo. No se transforma el payload, reintenta ni cambia la vinculación. Verificado en pantalla con HTTP 400 interceptado **antes de Cloud**, sin registrar QA.

Pruebas: **1053/1053** de aplicación y **133 comprobaciones SQL aisladas**. Los seis nuevos casos SQL caracterizan: inexistente, contacto distinto, número distinto, formato histórico equivalente, archivado y ausencia de autorización tras el rechazo. El caso histórico reproduce el defecto vigente; **no certifica una corrección de normalización**. Compilación OK.

### Corrección mínima propuesta, pendiente de autorización
No editar 0029 aplicada ni normalizar masivamente clientes. Una migración correctiva posterior debe comparar la representación canónica validada del teléfono guardado con el teléfono E.164 indicado, sin modificar `clientes`, Contact ID, documentos ni historial. Mantener rechazos por cliente inexistente/archivado, Contact ID ausente/distinto, teléfono inválido o realmente distinto.

No basta cambiar la línea de registro: revisar conjuntamente `_v5_motivo_qa`, preparación de destinatarios (guardar teléfono canónico), reclamo/confirmación y detección de números compartidos. Las rutas comerciales `_v5_motivo_destinatario`/registro de consentimiento comparten la suposición literal y deben conservar coherencia sin convertir QA en consentimiento. BAJA e idempotencia deben seguir operando sobre el mismo número canónico; dos representaciones del mismo número nunca pueden eludir la exclusión por duplicado. Reutilizar la política vigente, con validación fail-closed, no recortar prefijos extranjeros ni aplicar coincidencias parciales.

Regresión requerida para esa corrección: éxito para 9/51/051/+51 del mismo móvil peruano; extranjero E.164 válido sin reinterpretación; rechazo para distinto contacto/número, NULL, inválido, archivado e inexistente; duplicados en formatos mixtos; preparación y confirmación sin falso cambio de teléfono; cambio real bloqueado; BAJA de todo el número; consumo único y no reintento tras incertidumbre. Pasar el caso histórico de caracterización a éxito solo con la corrección autorizada y probar todas las etapas con PostgreSQL efímero.

Estado final leído: 0 autorizaciones QA, consentimientos, destinatarios y aprobaciones; sin `campanas_envio_habilitado` ni `campanas_qa_alcance`. No se aplicaron migraciones, publicaron cambios, modificó Kommo, registraron autorizaciones ni activaron interruptores. V3 y registro transaccional V4 no se tocaron.

## 15. Corrección autorizada de normalización V5 (11/12/2026)

### Regla y alcance comprobado
Dos representaciones válidas del mismo teléfono deben identificar al mismo destinatario en TODO V5; ningún vacío, inválido, contacto diferente, cliente archivado, número compartido, cambio real de número, revisión incorrecta o autorización vencida debe pasar por equivalencia de formato.

| Lugar leído y verificado | Resultado |
|---|---|
| `telefono.ts`, `campanas.ts`, `campanasCartera.ts` | Comparaciones canónicas; se añade `telefonoV5.ts` sobre la función existente para rechazar también texto mezclado con dígitos y prefijos extranjeros ambiguos. La función global no se modifica. Los formularios siguen exigiendo introducir E.164 validado. |
| `ConsentimientoPromocional.tsx`, `autorizacionQa.ts`, `consentimientoPromocional.ts` | Separación QA/comercial conservada; mensaje de identidad actualizado sin cambiar payload ni reintentar. |
| `CampanasAdmin.tsx`, `CampanaCicloPanel.tsx`, `campanasCiclo.ts` | Preparación y aprobación usan las RPC; programación/ejecución/envío QA continúan apagados. |
| `registrar_autorizacion_qa_v5`, `_v5_motivo_qa` | Comparación canónica en registro, snapshots, duplicados y BAJA; resto de identidad, revisión, vigencia, alcance y consumo intacto. |
| `registrar_consentimiento_v5`, `_v5_motivo_destinatario` | Comparación canónica del teléfono actual y de la evidencia; no convierte QA en consentimiento. |
| `preparar_destinatarios_v5`, `_v5_huella_audiencia` | Nuevos destinatarios guardan E.164; huella canónica. Índice nuevo protege unicidad canónica sin modificar el índice anterior ni filas. |
| `reclamar_destinatarios_v5`, `confirmar_antes_de_envio_v5` | Duplicados canónicos al reclamar; confirmación reutiliza motivos corregidos. No se modifica el fencing, SKIP LOCKED, consumo único ni incertidumbre. |
| `_v5_revocar_baja`, `revocar_por_baja_v5`, `registrar_baja_administrativa_v5` | Núcleo compara todos los formatos válidos, almacena nuevas BAJA canónicas y conserva idempotencia/historial. Wrappers intactos. |
| `kommo-campana-manual`, `campana-procesar-manual.ts`, `campana-kommo.ts` | Leídos: no tienen comparación alternativa de teléfonos; usan identidad de la cola y confirmación SQL antes de Kommo. No requieren cambios ni redespliegue. No invocados. |

### Implementación y compatibilidad
No existe una función normalizadora SQL previa en producción. Los helpers privados `_v5_normalizar_telefono`/`_v5_mismo_telefono` trasladan exclusivamente a V5 la política peruana y los planes de numeración de **libphonenumber-js/min 1.13.15**, ya instalada. La fuente reproducible es `scripts/v5-pg-test/generar-normalizacion.mjs`. Fuera de Perú se requiere prefijo internacional explícito y coincidencia con patrón/longitud/tipo del plan instalado; no se adivinan prefijos nacionales extranjeros ni se extraen dígitos de textos. Se aceptan espacios y separadores telefónicos, rechazando vacíos, texto, extensiones y formatos no concluyentes.

Historial Drizzle consistente: 30 entradas antes de aplicar. Las ocho funciones V5 preexistentes coinciden por MD5 de `prosrc` con los SQL 02/04 preparados. La cola estaba vacía, por lo que el índice canónico no tiene colisiones históricas. No se reescribe 0029 ni ningún teléfono de cliente.

Aplicada **exclusivamente 0030**, `comercial_v5_05_normalizacion_telefonos`, desde `05_normalizacion_telefonos.sql`. SHA-256 preparado e instalado idéntico: `fd5e3834bdbb3b3deac66bdf4ff4a2bee795eb671f92e4061078f33106d4cd25`. Los diez cuerpos instalados coinciden por MD5 con la fuente probada; índice nuevo verificado.

### Pruebas
- **206 comprobaciones PostgreSQL aisladas**: equivalencia nacional/internacional en ambos sentidos, 9/51/051/+51, separadores, 13 planes internacionales, distintos, inválidos, vacíos/NULL, contacto incorrecto, archivado, revisión/vigencia, compartidos mixtos, cambio de formato y número, huellas, índice único, consentimiento, BAJA e idempotencia.
- Flujo completo QA con teléfono nacional: autorización → preparación → aprobación → reclamo → confirmación/consumo; concurrencia conserva exactamente una confirmación y ninguna repetición tras resultado incierto o 429. Cero llamadas externas en el arnés.
- **1091/1091 pruebas de aplicación**; compilación automática OK. Se añaden 35 regresiones de paridad frontend/SQL y tres de resumen (histórico equivalente, texto inválido y número compartido mixto). Las fixtures de concurrencia tenían móviles peruanos de diez dígitos: se corrigieron a nueve sin cambiar las aserciones de concurrencia ni relajar validaciones. El historial inmutable se conserva en todas las pruebas.
- Navegador con sesión administrativa: solo Kevin coincide con VIP + octubre; mensaje administrativo visible ante HTTP 400 interceptado ANTES de Cloud. No se registró QA real. Evidencia `/tmp/browser/v5-normalizacion/mensaje.png`.

### Integridad posterior (conteos y MD5 antes = después)
| Datos | Filas | Huella |
|---|---:|---|
| Clientes | 475 | `b3db76579461b6a135c9cf81ce38fabf` |
| Contratos | 822 | `82491cf77af0318cb8da4df0bbd5e14d` |
| Alquileres | 1013 | `5a5d11a50a07813702ba155c67169097` |
| Pagos | 655 | `4349ab920eb720c8626300f3fb56e1d4` |
| Campañas | 2 | `bdd86667e53cfb6991eaa93e908a9fe6` |
| Promociones | 1 | `16cab171580abc125c7dc58fe169b49a` |
| Configuración interna | 4 | `c49e01d45fdc339b3e4940b8780ced62` |
| Cron | 1 | `9bb9ba2cf7c244df4221d596a58085ed` |

QA, consentimientos, destinatarios, aprobaciones y BAJA: **0 antes y después**. Kevin conserva `964611716`, activo, Contact ID 76347399; su campaña no se modifica. Las tres tablas privadas mantienen RLS, cero políticas y cero SELECT para anon/authenticated. Helpers/reclamo/confirmación solo servicio; registro/preparación mantienen las RPC administrativas existentes. Una lectura directa del helper con el rol restringido se rechaza, como corresponde; no se concedieron privilegios para probarlo. La equivalencia se ejercita en PostgreSQL aislado con el mismo código cuya huella instalada se verificó; no se ejecuta registro productivo de prueba.

### Repetición desde interfaz
Después de publicar, recargar la aplicación, buscar **72696484** y abrir **Autorización exclusiva de QA** (no Consentimiento promocional). Seleccionar **QA V5 KEVIN, versión 1**, Contact ID **76347399**, teléfono **+51964611716**, evidencia real y fechas vigentes con zona horaria (máximo 48 h). El teléfono histórico equivalente ya no debe producir QA_IDENTIDAD. Si aparece otro rechazo, detenerse y revisar su causa; no cambiar la vinculación ni reintentar a ciegas. Registrar sigue siendo una acción del administrador; no se realiza durante este despliegue.

No se enviaron mensajes, lanzaron Salesbots, modificó Kommo, registraron autorizaciones/consentimientos, activaron campañas/interruptores/cron, crearon contratos/Leads ni modificó V3/V4/promociones. No se necesita redesplegar Edge Functions: todos los cambios operativos de comparación son SQL.

### Publicación confirmada
Versión final **`edf889fe9fc5d7159c41c7e302d3757fe483639a`**, que incluye la corrección SQL y el mensaje de `62f4c3b` más la coherencia de las proyecciones V5. Publicador confirma `published_commit_sha` idéntico a las **2026-12-11T21:19:29.326123Z**; https://disfracesjulissa.lovable.app responde HTTP 200. Cierre: 206 comprobaciones SQL y 1091 pruebas de aplicación, compilación OK; cero QA, consentimientos, destinatarios, aprobaciones, BAJA e interruptores de campaña. La publicación no acredita un registro real de autorización: por restricción del despliegue ese paso queda para el administrador desde la interfaz.

## 16. Solicitud de ventana QA exclusiva — NO-GO con las barreras instaladas (12/12/2026)

Lecturas productivas a las **06:51:18 y 06:51:48 UTC** (01:51 UTC-5):

| Comprobación | Resultado |
|---|---|
| Campaña 3f2629f3-02ff-409a-9580-865785a4929c | QA V5 KEVIN, revisión 1, `aprobada`, sin promoción |
| Aprobación | 68cada4d-eed9-4726-ac33-425fc7e30bff; revisión 1, un destinatario, plantilla 145739 |
| Destinatario | 43001561-8fb9-4911-8477-9003548e3204; único en toda la cola, `pendiente`, 0 intentos, sin claim ni solicitud |
| QA | a67839ba-49a1-4763-8206-8ded8c14594a; vigente, sin consumo/revocación; mismo cliente, revisión, contacto y teléfono |
| Vencimiento de autorización | 13/12/2026 04:59:00 UTC = 12/12/2026 23:59:00 UTC-5; NO es el vencimiento de una ventana de ejecución |
| Identidad local | Kevin, 41872a92-8369-403a-9fee-2b21cfae66b6, activo; contacto 76347399; teléfono histórico 964611716, destinatario +51964611716 |
| Duplicados locales | Una sola ficha para el Contact ID y variantes peruanas exactas del número; un único destinatario |
| Consentimiento comercial / BAJA | 0 / 0 |
| Otra campaña | Una archivada, sin destinatarios |
| Acceso directo a cola/confirmación/resultado | Sin EXECUTE para anon/authenticated |
| Interruptores | `campanas_envio_habilitado` ausente (cerrado); código `ENVIO_CAMPANAS_HABILITADO=false`; UI general y QA false |

**No se habilita una ventana y no se asigna una hora de cierre ficticia.** La autorización QA y su alcance existentes habilitan la preparación administrativa, no un permiso temporal de envío.

Bloqueos confirmados leyendo las funciones instaladas y sus consumidores:

1. `_v5_envio_habilitado()` solo comprueba un booleano global. No contiene vencimiento ni campaña/revisión/destinatario; encenderlo no equivale al aislamiento solicitado y permite la rama de consentimiento comercial de reclamo/confirmación.
2. `_v5_alcance_qa_valido` admite hasta 48 horas; el alcance actual vence junto con la QA, no a los 30 minutos. El alcance no vincula explícitamente revisión, ID de destinatario, bot, plantilla ni fuente.
3. `procesarUnoManual` lee el alcance antes del reclamo. Tras confirmar SQL llama al adaptador sin relectura de una ventana temporal inmediatamente antes del POST. La confirmación consume QA y elimina el alcance; no basta añadir una relectura de ese mismo alcance después.
4. `lanzarSalesbotCampana` no ejecuta `validarPlantilla` ni una lectura remota de identidad/bot/canal antes de lanzar; los IDs constantes y la verificación del día anterior no certifican su configuración vigente. En esta revisión no se dispone de una conexión Kommo para renovar esas lecturas; no se hizo una llamada remota ni se infiere ausencia de disparadores.
5. La pantalla solo ofrece envío QA en `en_ejecucion`; pasar desde `aprobada` con los controles actuales requiere habilitar la ejecución general. No se debe ofrecer esa secuencia como si ya existiera una ventana exclusiva.

Preparación técnica necesaria antes de habilitar: control privado de ventana separado del alcance de preparación, ligado a campaña/revisión/QA/destinatario/contacto/teléfono/209475/145739/31554, inicio y cierre ≤30 minutos y ≤QA; validación por servidor en entrada, reclamo y justo antes del intento externo; reserva/consumo atómico de un intento persistente, sin reapertura tras caídas o incertidumbre; paso administrativo QA dedicado sin habilitar campañas generales; cierre por vencimiento y consumo sin cron; verificación remota de identidad y plantilla/canal y evidencia de configuración del bot. Certificar con pruebas de ventana vencida, revisión/identidad/recursos distintos, otra campaña, llamadas directas, carrera concurrente, vencimiento entre reclamo y envío, cierre y resultado incierto. No se implementó ni se certificó todavía esta barrera: activar solo booleanos sería inseguro.

No se cambian filas, controles, campaña, QA, destinatario, Kommo, V3/V4, promociones o cron. No se invoca el procesador, no se redespliegan funciones, no se publican cambios ni se aplican migraciones. Los cambios de esta revisión son únicamente documentación. La siguiente acción del administrador **no es pulsar Programar/Ejecutar/Solicitar envío**: esperar la certificación de aislamiento y su hora real de cierre.

## 17. Corrección autorizada de barreras exclusivas (12/12/2026)

Autorización: implementar, probar, aplicar solo la corrección, desplegar y publicar; **NO abrir una ventana ni enviar** durante el despliegue.

Se añade `campana_qa_ventanas` privada, con RLS, sin políticas ni acceso directo anon/authenticated. Solo RPC administrativas permiten abrir/consultar/cerrar; el consumo es exclusivamente service_role, con actor derivado de la sesión validada por el handler. La autorización administrativa de apertura incluye confirmación expresa de la configuración individual del bot; no renueva QA ni crea consentimientos. Reabrir una ventana vencida/revocada exige otra acción explícita y una QA todavía válida sin intentos.

El alcance SQL está limitado a 3f2629f3-02ff-409a-9580-865785a4929c, revisión 1, contacto 76347399, teléfono +51964611716, bot 209475, plantilla 145739, fuente 31554. Los recursos no son parámetros configurables del navegador. La campaña **permanece aprobada**; no se usan Programar/Ejecutar ni se encienden los permisos globales. El vencimiento se calcula como el mínimo entre hora SQL de apertura +30 minutos y vencimiento QA.

Inicio: sesión válida, administrador activo responsable, ventana abierta, campaña/revisión/aprobación por huellas, audiencia de exactamente una fila, QA separada vigente, identidad canónica única, cero intentos y cero solicitudes. Luego se hacen GET actuales de bot/contacto/plantilla+reviews, se revalida el administrador y una RPC transaccional vuelve a comprobar todo antes de consumir ventana+QA+destinatario. El advisory singleton y bloqueos de filas permiten una sola autorización irreversible. El orden de filas compartidas es destinatario→QA, compatible con la confirmación anterior.

La confirmación transaccional es el punto de autorización irreversible del único intento. Después no se puede retirar una solicitud ya iniciada: cerrar una ventana consumida conserva su evidencia, nunca permite repetir. Justo al despachar se comprueba el vencimiento en el servidor y un presupuesto monotónico conservador derivado del reloj SQL, descontando todo el viaje de la RPC; no depende del reloj del navegador ni de sincronización entre relojes. Si ese presupuesto se agotó, se registra rechazo sin POST y se mantiene el consumo. Un POST que empezó a tiempo puede terminar después del cierre; el vencimiento no puede retirar una tarea ya aceptada por Kommo.

El adaptador exclusivo no habilita `ENVIO_CAMPANAS_HABILITADO`; la ruta antigua general permanece apagada. El único POST es a Salesbot sobre contacto, sin redirecciones ni reintentos. Timeout/red o error al persistir resultado nunca restablecen el permiso. No se crea cron ni rescate automático.

`GET kommo-campana-manual` es una verificación administrativa de solo lectura; no reclama ni escribe. La API permite validar recursos visibles, contacto y review de plantilla/canal, **no** pasos internos, destinatario configurado ni disparadores del bot. El administrador debe comprobar esos puntos en Kommo antes de confirmar apertura; la interfaz informa esa limitación, no anuncia una verificación inexistente.

Pruebas: **243 comprobaciones PostgreSQL aisladas** (incluye dos sesiones concurrentes reales y permisos), **20 Deno** con HTTP simulado y **1096 Vitest**. Casos: ausente/vencida/revocada, otro alcance/revisión/contacto/teléfono, QA vencida/revocada, administrador inactivo, QA más corta, vencimiento antes del despacho, reloj SQL ausente/presupuesto agotado, doble solicitud, consumo único, incertidumbre, fallo de persistencia, recursos distintos, acceso directo denegado y ruta general apagada. La suite V5 conserva su baseline sintética y ejecuta SQL 06 byte a byte.

Aplicada **0031_comercial_v5_06_ventana_qa_exclusiva**. Historia Drizzle consistente antes del despliegue. Verificación posterior: tabla presente, **0 ventanas**, RLS ON/0 políticas; consumo sin EXECUTE anon/authenticated y con EXECUTE service_role; las huellas de clientes, campaña, destinatario, QA, aprobación, configuración y cron son idénticas antes/después. Campaña aprobada v1, destinatario pendiente/0 intentos y QA sin consumo/revocación conservados.

### Procedimiento administrativo tras publicar
1. Recargar Clientes y promociones → Campañas → QA V5 KEVIN → Gestionar. No pulsar Programar/Ejecutar.
2. Revisar «Ventana exclusiva QA»: versión 1, Kevin, contacto 76347399 y +51964611716. Pulsar «Actualizar verificación QA»; detenerse si hay bloqueo.
3. Revisar visualmente en Kommo bot 209475, única plantilla 145739, canal 31554, destinatario individual y ausencia de disparadores. La API no sustituye esta comprobación.
4. Solo cuando se autorice abrir: «Abrir ventana QA de hasta 30 minutos», marcar la confirmación de configuración y «Confirmar apertura (sin envío)». El servidor muestra el vencimiento exacto en Perú y registra al administrador responsable. Abrir **no envía**.
5. Si se autoriza solicitar el intento: el mismo administrador, antes del vencimiento, pulsa «Envío controlado QA», confirma Kevin y «Solicitar envío» una sola vez. Sin ventana válida la interfaz y API lo rechazan.
6. Para cancelar antes de consumir: «Cerrar ventana QA». Por vencimiento o consumo el permiso deja de servir automáticamente, sin cron. Si ya se consumió, revisar resultado e historial; no reabrir ni reintentar incertidumbre. «Aceptada por Kommo» no acredita entrega.

La apertura y el envío productivos no se prueban durante esta autorización. Su hora de cierre solo existe después de una apertura expresa.

### Verificación de despliegue y lectura remota
SQL preparado/aplicado SHA-256 idéntico: `3228197ba2bc486eb5321f06ae647ca42ece60547faa762302f92581a8c85ed6`. Solo se despliega `kommo-campana-manual`; el servidor reutiliza los secretos Kommo existentes sin leerlos ni exponerlos al navegador.

La repetición real detectó que el listado HAL de bots usa `_embedded.items`, no `bots`, y que la ruta completa documentada de plantilla es `/api/v4/chats/templates/145739?with=reviews`. Se corrigió el lector y se añadió una regresión de paginación GET con esa estructura. Tras la corrección, la sesión administrativa real recibió **HTTP 200 / RECURSOS_VERIFICADOS**: bot 209475 disponible, plantilla 145739 WABA/MARKETING/es con texto exacto y review aprobada de fuente 31554, contacto 76347399 con teléfono inequívoco +51964611716. Los pasos internos y disparadores siguen sin ser verificables por la API; no se ejecutó ningún POST hacia Kommo.

Navegador `/tmp/browser/ventana-qa`: estado real inexistente, envío deshabilitado y Programar bloqueado; recursos actuales verificados; diálogo de apertura exige casilla y se canceló sin confirmar. Pruebas directas con sesión: payload inválido **400**, petición exacta sin ventana existente **403 / VENTANA_INEXISTENTE**; sin sesión válida **401**. Ninguna de estas pruebas abre ventanas, reclama destinatarios ni consume QA. Las capturas muestran la pantalla real y el diálogo cancelado.

Lectura final **12/12/2026 07:09:15 UTC**: **0 ventanas**, 0 consentimientos; campaña aprobada, destinatario pendiente/0 intentos/sin solicitud, QA vigente/sin consumo/sin revocación, permiso global ausente (OFF). Todas las huellas verificadas siguen iguales al precheck. Seguridad básica completada sin hallazgos; no equivale a un análisis profundo del código.

Versión de interfaz solicitada para publicación: **d58abbd** (corrección principal **8b17799**, cierre de verificación **49ab023**). Función desplegada con sello `49ab0232bc79`, release `rc-2e-49ab0232bc79-20261212T071026Z`; fuente remitida SHA-256 `542ebc586ec6d65377d4ff68460d98f238a6b235f3b3b246ed44881884b6ce45`. GET administrativo real devuelve ese sello, recursos verificados; llamadas directas inválidas/sin ventana mantienen 400/403.

Reejecución final: **1096/1096** de aplicación y **36/36 Deno** (20 de ventana +16 anteriores de campañas). Compilación OK. Los estados abierta/vencida se comprobaron también en navegador con respuesta SQL simulada, sin abrir ventanas reales; la caducidad deshabilita el envío y se muestra la hora peruana. La publicación solicitada no acredita por sí sola que se haya actualizado el sitio: confirmar el SHA publicado antes de declarar el cierre.

**Publicación confirmada:** `published_commit_sha=d58abbdee4af3b1a812241c189f294db7e82e3af`, `published_at=2026-12-12T07:11:55.573446Z` (**02:11:55 Perú**). https://disfracesjulissa.lovable.app responde HTTP 200. El acta posterior de documentación no cambia esa versión de interfaz. No se abrió ninguna ventana, no existe hora de vencimiento de ejecución todavía y no se realizó ningún envío; el permiso global permanece apagado. Quedan para el administrador la comprobación visual interna del bot, una apertura expresa y, solo cuando esté autorizado, la solicitud del único intento.

## 18. Diagnóstico del primer intento QA HTTP 503 (12/12/2026)

**No reintentar ni reabrir la ventana.** Esta revisión es diagnóstica; no cambia código ejecutable, no aplica migraciones, no despliega ni publica. Solo cierra preventivamente la ventana autorizada por Kevin y conserva las demás filas.

### Evidencia de la solicitud
- POST recibido entre 07:19:03 y 07:19:07 UTC (02:19 Perú); respuesta 503 a las 07:19:07.364 UTC, duración 4175 ms. Request ID `01a2691e-9b15-7bff-8ca6-ba549e97afe1`, despliegue de función versión 15.
- Boot: `49ab0232bc79`, release `rc-2e-49ab0232bc79-20261212T071026Z`. Es el sello esperado del servidor incluido en la interfaz publicada d58abbd; ese commit únicamente actualizó el sello, no cambió el handler respecto de 49ab023.
- GET /api/v4/bots, /api/v4/contacts/:id y /api/v4/chats/templates/:id dieron 200. A las 07:19:07 el handler registra `campana_qa_error`, detalle `No autorizado`.
- PostgreSQL a las 07:19:07.186 UTC registra SQLSTATE 42501 y la pila exacta: `clasificacion_comercial_clientes(date,uuid[])` línea 4 → `_v5_motivo_qa` línea 22 → `_v5_ventana_base` línea 18 → `consumir_ventana_qa_v5` línea 14. La consulta registrada es la llamada a consumir, no un lanzamiento remoto.
- El cuerpo HTTP histórico no está almacenado en los registros disponibles. La rama catch del código desplegado construye exactamente `{"ok":false,"codigo":"VERIFICACION_NO_DISPONIBLE","build":"49ab0232bc79"}`. Es reconstrucción del código y la rama confirmada, no una captura independiente del cuerpo recibido en el navegador. No se repite el POST para recuperarlo.

### Causa y ausencia de lanzamiento en este intento
La Edge valida al administrador con su sesión, pero llama al consumo con el cliente service_role. Dentro del consumo, `_v5_motivo_qa` llama a la RPC pública administrativa `clasificacion_comercial_clientes`, que exige `auth.uid()` no nulo y rol admin. El contexto service_role no aporta el UUID del administrador; pasar `p_actor` no cambia `auth.uid()`. La comprobación falla pese a que el administrador externo es válido.

La pila prueba que el fallo está en la revalidación previa a las UPDATE de consumo. La transacción no consumió ventana, QA ni destinatario. El código espera una respuesta de consumo satisfactoria antes de llamar a `lanzarIntentoQA`; al lanzar la excepción abandona el flujo y devuelve 503. **Para esta solicitud identificada, la evidencia conjunta de pila SQL, orden del código y filas intactas es concluyente de que no se invocó el POST de lanzamiento a Kommo.** No se basa solamente en la ausencia de un log de POST (el adaptador de lanzamiento no usa kommoFetch).

Kommo leído sin modificaciones: contacto 76347399 / +51964611716, GET 200. GET eventos del contacto y GET outgoing_chat_message entre 07:17 y 07:22 UTC devolvieron 204, sin eventos disponibles. Esto corrobora ausencia de actividad visible, pero no constituye una consulta de ejecuciones de Salesbot: la API examinada no acredita por sí sola ausencia de ejecuciones internas o acciones externas ajenas a esta solicitud.

### Estado real y cierre preventivo
- Campaña aprobada, revisión 1.
- Destinatario 43001561-8fb9-4911-8477-9003548e3204: pendiente, intentos 0, sin claim, solicitado_at ni reclamado_at, resultado vacío.
- QA a67839ba-49a1-4763-8206-8ded8c14594a: vigente, sin consumo/revocación; vence 13/12/2026 04:59 UTC.
- Ventana bbacb9f5-c6b4-4e31-92d9-5379861204de: abierta originalmente 07:17:46.54015 UTC, vence originalmente 07:47:46.54015 UTC. Cerrada preventivamente por actualización condicionada a abierta/sin consumo/sin claim, a las **07:20:57.049434 UTC = 02:20:57.049434 Perú**; estado revocada, revocada_por responsable c9a0c5ca-554a-420d-8a2f-8a70ededc3dc. No se alteran vencimiento, contadores ni autorizaciones.
- Consentimientos comerciales 0; permiso comercial general ausente (OFF).
- Pantalla real con sesión administrativa: ventana revocada y botones Envío controlado QA/Cerrar deshabilitados, sin POST de ejecución (`/tmp/browser/qa-503-cierre`).

La interfaz seguía habilitando el botón porque su condición es ventana vigente + recursos verificados + no ocupado. El 503 no lleva estado de ejecución, solo código; el aviso no bloquea futuros clics. Tras refrescar, la transacción fallida deja ventana abierta/destinatario pendiente, por lo que vuelve a habilitar. No había un consumo oculto ni una solicitud aceptada detrás de esos ceros.

### Corrección mínima propuesta, todavía no aplicada
1. En los dos helpers privados V5 que comparten la dependencia (`_v5_motivo_qa` y `_v5_motivo_destinatario`), usar `_clasificacion_comercial_base` interna con idéntica fecha y cliente, conservando íntegra la RPC pública administrativa y todos los controles de actor, identidad, revisión, aprobación, QA, aislamiento y consumo. La base instalada es la misma que usa la RPC pública; no requiere inventar una categoría ni conceder acceso público.
2. Diferenciar errores previos al consumo de incertidumbre posterior; registrar fase/código SQL/request ID sin secretos y no presentar un rechazo interno como una indisponibilidad genérica de Kommo. No clasificar una falla posterior como no enviado.
3. Ante cualquier fallo de solicitud en la UI, bloquear otro envío para esa ventana, refrescar el estado y exigir revisión administrativa; no restablecer el bloqueo con Actualizar. Mantener cerrada esta ventana y no renovar automáticamente la QA.

### Regresiones propuestas
- SQL con la clasificación real, rol service_role y auth.uid() NULL, actor administrativo válido: consumo exclusivo correcto y único. Admin inactivo/actor distinto/contacto distinto siguen rechazados; anon/authenticated sin acceso al consumo.
- Reproducir el rechazo 42501 anterior y demostrar cero cambios/claims/intentos y cero POST; luego verificar la corrección sin ejecutar HTTP real.
- Prueba de paridad entre RPC pública y base interna para VIP/ocasional/excluido/revisión; revisar también la rama destinatario comercial sin activarla.
- Handler con consumo que lanza 42501: cero llamadas a lanzar/registrar; registrar fase previa. Error después del consumo mantiene incertidumbre y nunca reautoriza.
- UI con 503 de verificación y ventana aún abierta: aviso comprensible y segundo envío bloqueado incluso tras refrescar; consumir/timeout/persistencia fallida nunca ofrece reintento.
- Conservar las pruebas de concurrencia, vencimiento, QA revocada, recursos cambiados, permisos generales OFF y consumo irreversible.

Brecha del arnés anterior: `15_stub_ejecucion.sql` sustituye `clasificacion_comercial_clientes` por una función SQL que lee t_categoria sin comprobar auth.uid(). Además, las pruebas usan test.uid de admin y las Deno simulan consumir satisfactoriamente. Las 243 comprobaciones no ejercían la llamada real service_role → RPC administrativa; no certificaban este contexto productivo. En esta revisión se proponen regresiones, no se declara que ya se hayan ejecutado.

## 19. Cierre correctivo autorizado del HTTP 503 (12/12/2026)

Autorización del documento adjunto: corregir contexto y dependencia equivalente, bloqueo persistente, pruebas con SQL real, aplicar exclusivamente la migración necesaria, función e interfaz actualizadas. **Sin abrir ventanas, registrar nuevas QA, ejecutar Salesbots o enviar mensajes.** No se simula auth.uid() en producción ni se amplía acceso público.

### Cambio efectivo
- `_v5_motivo_qa` y `_v5_motivo_destinatario` ahora reutilizan `_clasificacion_comercial_base`, el mismo cuerpo interno de V2 que usa la RPC administrativa. `clasificacion_comercial_clientes` conserva intacta su protección por identidad/rol; los helpers privados no ganan grants públicos.
- Se corrige el rechazo de la categoría real V2 `pendiente_revision`, además de los valores anteriores. Las reglas de cálculo V2 no cambian.
- `campana_qa_procesamientos` es privada con RLS ON/0 políticas y sin acceso directo anon/authenticated. El único registro inicial conserva el incidente confirmado 01a2691e-9b15-7bff-8ca6-ba549e97afe1/SQL_42501 de la ventana revocada; no es un nuevo intento ni una autorización.
- La Edge verifica JWT y admin activo con el cliente de la sesión; deriva `p_actor` de getUser, no del navegador. Zod estricto rechaza campos ajenos, incluidos actores arbitrarios.
- `iniciar_procesamiento_qa_v5` registra una barrera única por ventana antes de verificar Kommo; no puede iniciar otra solicitud con cualquier procesamiento previo no revisado del destinatario. No se puede usar dos veces la misma ventana, ni siquiera después de revisar.
- `consumir_procesamiento_qa_v5` revalida y consume mediante el SQL real en una subtransacción; una excepción previa conserva una falla confirmada y cero consumos. Pérdida de respuesta posterior al commit queda bloqueada por el registro persistido. El adaptador no despacha hasta recibir un consumo correcto y conserva el presupuesto de vencimiento SQL.
- Resultado: `fallo_antes_consumo`, `consumido`, `aceptado`, `fallo_despues_consumo`, `incierto`. La finalización consulta el consumo real de la ventana, no una suposición del worker. Un error posterior de persistencia no revierte nada ni autoriza otro POST. Registros terminales no son sobrescritos por un worker tardío.
- Apertura administrativa directa bloqueada por cualquier procesamiento no revisado, incluidos los preparándose/caídos. Los trabajadores generales excluyen toda QA y la confirmación anterior rechaza tokens QA previamente reclamados. Los permisos generales siguen OFF.
- `revisar_fallo_qa_v5` exige admin activo, motivo y falla terminal previa al consumo, ventana revocada, destinatario intacto y QA sin consumo. Registra actor/motivo/historial; nunca reabre, cambia contadores o libera incertidumbre. No se ejecutó esa revisión en producción.
- La UI muestra el incidente real, deshabilita envío y apertura después de recargar, bloquea inmediatamente el segundo clic y permite revisar mediante un diálogo explícito separado. Actualizar no elimina el bloqueo.

**Límite de admisión:** el bloqueo durable de procesamiento empieza cuando la RPC de inicio confirma su escritura. Si la admisión misma no llegó a confirmarse (por ejemplo, caída del almacenamiento), no se ejecuta ninguna lectura remota/consumo/POST, pero no se promete un registro persistente inexistente. La UI distingue `entrada_no_confirmada` e informa que el bloqueo persistente no está verificado. No equivale a un procesamiento ya admitido que pueda reanudarse. Una respuesta perdida después de escribir la barrera sí conserva el bloqueo. Nunca se declara «no enviado» para una pérdida de respuesta de consumo no reconciliada.

### Pruebas y alcance
- **63 comprobaciones SQL/integración PASS**, en PostgreSQL 16 efímero sin acceso al backend productivo. Carga byte-exacta de migraciones numeradas 0017,0021,0022,0026–0031 y correctiva 07. Baseline reducido precomercial; roles/active-staff se extraen de los cuerpos reales. No se usa t_categoria ni una clasificación sin controles.
- Antes de corregir: contexto service_role con auth.uid NULL reproduce exactamente 42501 de la RPC pública y demuestra ventana/QA/destinatario sin consumo. Después: consumo real exitoso, VIP derivado de cinco contratos válidos, paridad V2, revisión/exclusión reales, actor inválido/inactivo, revocación/vencimiento después de iniciar, permisos privados, bloqueo histórico/recarga, worker tardío, dos sesiones simultáneas con un consumo, legado sin capacidad QA e incertidumbre irreversible.
- Integración importa `ejecutarSolicitudQA` y `lanzarIntentoQA` reales, llama a todas las RPC críticas mediante sesiones SQL de servicio/admin del mismo clúster y simula únicamente recursos/transporte externo Kommo. Comprueba HTTP-status 503 previo al consumo, cero lanzamientos, persistencia del bloqueo en sesión nueva, aceptación y pérdida de respuesta de persistencia. No arranca el handler HTTP completo ni reproduce toda la infraestructura de autenticación/los triggers de producción; no atribuir esa cobertura a la prueba.
- **26/26 Deno** de la función, incluidos gate/503/cero POST/consumo incierto/persistencia y las validaciones previas.
- **1100/1100 de aplicación** (85 archivos); dos pruebas de pantalla ejercen un error, actualización y nueva sesión sin permitir otra solicitud. Compilación final OK.
- Revisión estática separada: se cerraron las dos vías de bypass por apertura directa y trabajadores generales. Escaneo básico sin hallazgos; no sustituye revisión profunda.

### Migración, integridad y servidor efectivo
Aplicada únicamente **0032_comercial_v5_07_contexto_privado_bloqueo_qa**. SQL preparado/aplicado SHA-256 idéntico: `20968618d01b72d7c4a42c16335e58695d6ab7eb8af45793b26d554b0283e9bd`.

Huellas antes/después idénticas: clientes 475, campañas 2, destinatarios 1, QA 1, ventanas 1, configuración 5, consentimientos 0; contratos 822, alquileres 1013, pagos 655, aprobación 1, promoción 1. La única fila nueva es el registro privado del incidente histórico, sin revisión marcada. Campaña aprobada v1; destinatario pendiente/0; QA vigente/sin consumo/revocación; ventana anterior revocada/sin consumo y con vencimiento original conservado.

Corrección principal **9e2a6a9**. Función efectiva sellada `9e2a6a97a74e`, release `rc-2e-9e2a6a97a74e-20261212T073619Z`; fuente remitida SHA-256 `e5b4605eb537c68d601ad9cdb51f08be647ef34cf78335e539eba74c04057aa0`. GET administrativo real dio **200 / RECURSOS_VERIFICADOS** con ese sello. No se repitió ningún POST productivo, ni siquiera para comprobar el rechazo de la solicitud anterior.

Navegador `/tmp/browser/qa-503-correctivo`: estado histórico revocado y fallo previo visibles; apertura/envío deshabilitados; recarga conserva bloqueo; diálogo de revisión requiere confirmación/motivo y se canceló sin escribir. No se abrió una ventana ni se registró una revisión/QA.

### Nueva prueba, solo tras revisión y autorización
1. Recargar Clientes y promociones → Campañas → QA V5 KEVIN → Gestionar. Confirmar campaña v1, ventana revocada y fallo anterior confirmado antes del consumo.
2. Cuando se autorice la revisión, usar «Revisar fallo previo (sin abrir)», documentar la evidencia y confirmar. Esto no abre una ventana ni envía; no funciona para consumo/resultado incierto/worker sin concluir.
3. Solo con autorización expresa de una nueva ventana, renovar la lectura de recursos y comprobar en Kommo la configuración interna individual y ausencia de disparadores. La API no certifica esos pasos internos.
4. Abrir una ventana NUEVA; no reutilizar la anterior. Revisar responsable y vencimiento de servidor, máximo 30 min y nunca posterior a QA. Solicitar un único envío solo si ha sido autorizado.
5. Cualquier fallo queda bloqueado para revisión. Un consumo o resultado incierto jamás se restablece ni se reintenta. Cerrar la ventana si se cancela antes de consumir.

Existe evidencia concluyente de que la solicitud anterior no lanzó Kommo (sección 18); por ello no hay una llamada anterior que pueda duplicarse al preparar una nueva prueba autorizada. Esto no promete entrega, no elimina la limitación de correlación Kommo y no es una garantía universal de ausencia de incidencias futuras.

### Verificación final de la entrada y publicación
La comprobación independiente `deno check` de `index.ts` detectó una unión opcional en el estado HTTP, fuera de los imports de la prueba de ventana. Se acotó el valor con una comprobación de tipo antes de construir la respuesta, sin modificar consumo/identidad o el registro de incidentes. El arnés ahora comprueba también la entrada real; `deno check`, 26 Deno y las 63 comprobaciones aisladas volvieron a pasar. Cambio **cf783ab**, sello final **cf783ab32812**, release `rc-2e-cf783ab32812-20261212T074153Z`.

Primera publicación de la corrección confirmada por la plataforma: **2f74ecada77b1c28685a12672e2f82b9f95f0aa1**, 12/12/2026 **07:39:20.270046 UTC**. Solicitud HTTP del sitio con navegador/UA estándar: 200; la petición inicial de urllib sin UA de navegador fue rechazada 403 y no se usa como evidencia de disponibilidad de la aplicación. Se republica el cierre final de entrada/sello; no implica otra migración ni un intento QA.

Sello final remitido de la función: source SHA-256 `90c892e571ed17b51b2eff50e5f414eabc995d4818ba5c9d986068199a16b6dd`. La llamada GET sin sesión retornó 401/NO_AUTENTICADO, como debe hacerlo. Una nueva sesión administrativa no estuvo disponible al final del turno: no se creó cuenta de prueba ni se cambió de identidad para obtenerla. La verificación administrativa real de recursos/UI de este cierre fue la anterior con sello 9e2a6a97a74e; el ajuste posterior solo acota el tipo del estado HTTP y actualiza el sello, y la entrada final se comprobó con Deno.

Log real de arranque final confirmado **12/12/2026 07:42:18 UTC**: `commit=cf783ab32812`, `release=rc-2e-cf783ab32812-20261212T074153Z`. No hay una lectura administrativa nueva ni un lanzamiento detrás de esa comprobación: corresponde al GET sin sesión rechazado 401.

**Publicación definitiva confirmada:** `published_commit_sha=3998845ba96ec7ff4858242c97333956bfa72e30`, `published_at=2026-12-12T07:43:54.20442Z` (**02:43:54 Perú**). La interfaz final incluye el bloqueo y la revisión separada; la función efectiva tiene sello cf783ab32812 verificado en logs. Historial de migraciones consistente, 33 entradas aplicadas, sin hallazgos. Lectura final: 1 ventana revocada, 0 abiertas/consumidas; único destinatario pendiente/0 intentos/sin solicitud; permiso general ausente y consentimiento comercial 0. El registro del incidente sigue sin revisión. No se abrió una nueva ventana, no se ejecutó ningún POST productivo, no se cambió Kommo, V3/V4, promociones ni tareas programadas. La documentación posterior no modifica la interfaz publicada.

## 20. Diagnóstico del envío aceptado, BAJA y revisión del PR #14 (12/12/2026)

Revisión de solo lectura solicitada tras la recepción efectiva confirmada por Kevin. No se hizo merge, no se aplicó 0033, no se publicó, no se registró BAJA, no se abrió una ventana ni se envió otro WhatsApp. No se modificaron Kommo, V3, V4, promociones, intentos, autorizaciones o resultados.

### Estado productivo real
- Campaña `3f2629f3-02ff-409a-9580-865785a4929c`, QA V5 KEVIN, revisión 1: **aprobada**, con aprobación de una audiencia y plantilla 145739.
- Destinatario `43001561-8fb9-4911-8477-9003548e3204`: **solicitud_aceptada**, `intentos=1`, sin claim; reclamado/solicitado 07:55:36.674392 UTC y actualizado 07:55:37.129427 UTC. `resultado.ultimo` conserva `codigo=HTTP_202`, `no_recibido=false`, ventana `77385cdf-a57f-414d-87ad-12818340f821` y build `cf783ab32812`.
- Procesamiento `6b436b95-d3c6-4aab-a7bd-cf318a1f9701`: historial preparando → consumido → **aceptado**, código HTTP_202; cierre 07:55:37.311837 UTC.
- QA `a67839ba-49a1-4763-8206-8ded8c14594a`: **consumida** a las 07:55:36.674392 UTC, resultado `solicitud_aceptada`; no revocada. La ventana 77385cdf está **consumida**, con el mismo instante de consumo. La ventana anterior bbacb9f5 permanece revocada. No hay ventanas abiertas.
- Consentimientos comerciales de Kevin: **0**. `consentimiento_bajas_v5`: **0 filas**; por tanto, la BAJA todavía no está registrada localmente y no se creó un duplicado.
- El permiso general `campanas_envio_habilitado` sigue ausente (OFF). GET administrativo actual de `kommo-campana-manual` respondió 200/RECURSOS_VERIFICADOS con build `cf783ab32812`, contacto 76347399, bot 209475, plantilla 145739 y fuente 31554.

Kommo, exclusivamente GET: evento saliente `01m9mm05754mvnf6n0h1fffe77`, mensaje WABA `29118110-ba47-4a5e-bb95-bf560d936ad9`, **07:55:37 UTC = 02:55:37 Perú**. Evento entrante `01m9n2vvt8f017rj85etphaakn`, mensaje WABA `f80ee454-7b39-4970-9f6d-e1ea538ae50b`, **12:15:25 UTC = 07:15:25 Perú**. Ambos pertenecen al talk 24383; la conversación liga contacto 76347399 y fuente 31554. La API no devuelve el texto: la identificación del entrante como BAJA procede de la confirmación administrativa de Kevin, no de una lectura de contenido que la API no ofrece.

**HTTP 202 acredita aceptación de la solicitud, no entrega.** La recepción/entrega indicada por Kevin y visible en Kommo es evidencia externa; no se transforma el destinatario en `entrega_acreditada` ni se atribuye una entrega por API.

### Causa raíz del contador cero
No hay pérdida de persistencia ni un resultado incierto. La RPC `indicadores_campana_v5` agrupa los estados reales y la pantalla «Gestión de campaña → Resultados de envío» muestra actualmente **Solicitudes aceptadas: 1**, Pendientes 0 y Entregas acreditadas 0. Se comprobó con sesión administrativa real tras recargar, con respuesta RPC 200 y sin escrituras.

El cero procede de otra zona: el resumen inferior de `CampanasAdmin.tsx` contiene literalmente «Solicitudes aceptadas: 0», «Entregas acreditadas: 0», «Errores de envío: 0» y «Resultados inciertos: 0». Es texto fijo, no una consulta. El PR #14 añade una alerta de discrepancia y mejora el mensaje de ventana aceptada, pero **conserva ese resumen fijo**. Corrección mínima: eliminar ese resumen duplicado o enlazarlo a indicadores reales; no modificar la fila productiva. No se necesita conciliación de datos.

### Revisión del PR #14, commit 3ef4959c4df929291bec86d409db7a1f08a98bce
Los cinco checks publicados para ese SHA figuran aprobados; esta revisión no los presenta como una nueva ejecución local ni como certificación productiva. La migración `0033_comercial_v5_baja_numero.sql` es estáticamente compatible con el esquema instalado: reemplaza `_v5_motivo_destinatario(uuid,bigint,text,uuid,text[])` y `_v5_revocar_baja(text,text,bigint,timestamptz,text,uuid,text)` conservando firmas, retorno, SECURITY DEFINER y search_path. Producción tiene 33 entradas Drizzle consistentes, las columnas referenciadas, RLS ON y 0 políticas en la tabla privada de BAJA. Los helpers no tienen EXECUTE anon/authenticated; las RPC administrativas existentes conservan su control.

Resueltos correctamente por el PR: BAJA independiente aunque no exista consentimiento, bloqueo por número normalizado, idempotencia por referencia, rechazo de reutilizar una referencia con otro teléfono, bloqueo de QA futuras, revocación solo de QA vigentes y conservación de QA consumidas. No altera destinatarios, intentos ni resultados, y mantiene la distinción aceptación ≠ entrega. No cambia Edge Functions.

**NO-GO para merge/publicación del SHA actual** hasta corregir en la misma rama:
1. `autorizacionQa.ts` valida y envía BAJA con el normalizador histórico permisivo. Una entrada con texto puede convertirse en un E.164 y bloquear un número extraído de una anotación. Usar `normalizarTelefonoV5` tanto en validación como en `p_telefono`, sin cambiar el normalizador global. Añadir regresiones de texto/extensiones/paréntesis/longitud.
2. La proyección de cartera puede contar como «consentimiento acreditado» un otorgamiento posterior a una BAJA aunque el servidor devuelve `baja`. Incorporar el bloqueo por número mediante consulta administrativa, sin SELECT público de la tabla privada, y probar BAJA → nuevo otorgamiento. Si esto añade una RPC, incluir su definición y ACL en la migración revisada.
3. Sustituir o retirar el resumen inferior fijo en cero y probar el flujo completo: tras recargar, una aceptación persistida muestra 1 y entrega sigue 0. La alerta nueva por sí sola no corrige ese resumen.

Política propuesta por el PR: una BAJA histórica bloquea al número incluso si después se registra otro otorgamiento. Es conservadora y no reactiva envíos, pero la ficha debe explicar que ese nuevo registro **no levanta BAJA**. Cualquier reconsentimiento que reactive el número requiere una política auditable y autorización independientes; no basta comparar fechas ni borrar la BAJA.

Pruebas que deben completar los checks: conservación integral de todas las columnas de QA consumida, rechazo explícito de una QA nueva posterior a BAJA, carrera BAJA contra registro/consumo QA y discrepancia de indicadores a través del componente padre con consulta real simulada, no solo montando el panel hijo.

### Despliegue y QA final, solo tras corrección y autorización
1. Revisar el nuevo diff y checks; repetir precheck de producción. Hacer merge únicamente cuando se autorice.
2. Aplicar solo la migración 0033 revisada (no aplicar además la copia documental `docs/comercial-v5/sql/08_baja_numero.sql`). Verificar funciones, ACL, RLS y huellas de campaña/destinatario/QA/ventanas. No hay redespliegue Edge en el diff actual; publicar el frontend corregido. Si se añade una RPC de proyección, debe quedar dentro de la migración aprobada.
3. Recargar Campañas → QA V5 KEVIN → Gestionar: 1 solicitud aceptada, 0 entregas acreditadas por API, ventana consumida y sin posibilidad de reintento. No abrir otra ventana.
4. Para registrar la BAJA real, con autorización separada, comprobar primero que `f80ee454-7b39-4970-9f6d-e1ea538ae50b` sigue ausente. Usar contacto 76347399, teléfono +51964611716, recibido_at `2026-12-12T12:15:25Z` y la evidencia administrativa de Kevin. El resultado esperado con los datos actuales es `sin_consentimiento`, `revocados=0`, `qa_revocadas=0`; la QA histórica debe seguir consumida y el destinatario aceptado con un intento.
5. Verificar que la referencia queda registrada una sola vez, que una segunda lectura/registro idempotente no duplica y que futuras QA/audiencias del número quedan bloqueadas. No enviar mensajes como parte de esta comprobación.

Estado de esta revisión: diagnóstico cerrado, PR condicionado a los tres ajustes; sin conciliación ni escrituras productivas.


## 21. BAJA verificada y diagnóstico de indicadores — propuesta para revisión

El solicitante informa recepción y respuesta BAJA de una prueba del 12/12/2026; este cambio no consulta ni modifica el estado productivo y no convierte ese informe en un evento SQL. La ficha ya dispone de BAJA administrativa independiente: `registrar_baja_administrativa_v5` y `_v5_revocar_baja` registran referencia, teléfono normalizado, evidencia, fecha y actor, revocan consentimientos y QA vigentes del número, preservan consumidas y usan la referencia como clave idempotente. El error «No hay consentimiento...» procede de la acción distinta de revocar consentimiento; no debe crearse un consentimiento ficticio.

La propuesta hace más visible «Registrar BAJA verificada» y normaliza antes de invocar la RPC. Se detectó que `_v5_motivo_destinatario` no consultaba directamente el registro de BAJA: si después se registra un otorgamiento para el mismo número, podía volver a evaluar como elegible. La migración aditiva 0033 agrega esa comprobación normalizada al helper comercial, sin alterar V2/V3/V4, el flujo QA, historial ni permisos. La BAJA sigue prevaleciendo hasta que se apruebe una política explícita de levantamiento; este cambio no inventa una política para retirar el bloqueo.

Resultados: `registrar_resultado_v5` guarda solicitud y autorización QA, mientras `indicadores_campana_v5` cuenta los estados de la revisión vigente. `consultar_ventana_qa_v5` marca todo procesamiento no revisado como bloqueado y la UI mostraba un motivo genérico de revisión incluso para el estado aceptado. Se aclara el texto en ese caso sin desbloquear ni permitir reenvío. Si la fase indica aceptación y el contador es cero tras una lectura correcta, la UI muestra discrepancia para revisión; no inventa una aceptación en la cola ni una entrega. La revisión posterior de solo lectura en main 63a9be8 confirmó persistencia correcta y atribuyó el cero al resumen inferior con valores fijos; no se requiere conciliación. HTTP 202 solo acredita aceptación por la API; una captura externa requiere revisión humana y no altera por sí sola el estado de la cola.

QA propuesto: el job de base existente ejecuta el arnés de PostgreSQL 16, con fixtures sustituidos en una copia efímera y sin red durante la ejecución. Cubre BAJA sin consentimiento, números compartidos, normalización, duplicados, permisos, conservación de QA consumida y bloqueo después de otorgamiento; el arnés de SQL real simula Kommo e incorpora comprobación de indicadores tras la aceptación. El resultado concreto consta en los checks del PR; no se declara aprobado hasta su ejecución. El replay parte de un esquema precomercial reducido y no demuestra paridad con Lovable Cloud.

Despliegue futuro, solo tras aprobación: revisar diff y resultados del commit; cotejar la migración 0033 y su historial con el esquema real, aplicar una sola vez la migración aprobada, sincronizar y publicar la interfaz; contrastar en lectura los estados de campaña, destinatario, autorización y procesamiento del intento identificado antes de cualquier conciliación. Registrar la BAJA verificada con referencia y evidencia, sin reenviar ni reabrir la ventana. No cambiar cron, permisos generales, Salesbots, V3/V4 ni promociones. No hay workflow de GitHub Actions de despliegue en el repositorio; la CLI Supabase instalada no acredita por sí sola un canal autorizado o configuración para Lovable Cloud. No se efectuó despliegue, consulta de producción ni contacto con Kommo en esta revisión.


### Ajustes posteriores al informe productivo

La validación administrativa de BAJA usa el normalizador estricto V5 en TypeScript y PostgreSQL. La RPC administrativa de proyección devuelve solo identificadores de clientes activos con BAJA, mantiene privada la tabla y falla cerrada si no puede consultarse. La proyección excluye esos clientes incluso tras un nuevo otorgamiento; no existe mecanismo de reincorporación. La preparación, aprobación y validación previa conservan las comprobaciones del servidor. Se retiran los contadores estáticos agregados; los resultados reales se consultan por campaña, sin atribuir entrega a HTTP 202. Un error de consulta se informa como no disponible.

**Verificación pendiente:** los controles del nuevo commit deben ejecutarse y revisarse en Actions. La compatibilidad productiva documentada en la sección 20 se refiere a la versión anterior de 0033; la RPC y ACL añadidas necesitan una nueva revisión antes de aplicarse. La prueba aislada no demuestra paridad con Lovable Cloud. No se registró la BAJA real ni se modificó el envío histórico.


### Concurrencia BAJA y última comprobación previa al POST

Se identificó un intervalo después del consumo SQL en el que el flujo anterior solo comprobaba vencimiento. La propuesta incorpora `verificar_antes_lanzamiento_qa_v5` en 0033, ejecutable exclusivamente por `service_role`, y hace que la Edge Function consulte esa comprobación tras el consumo y antes del POST. Ante BAJA o error de lectura no llama a Kommo, conserva el intento consumido y registra el resultado de no envío; no reinicia el permiso. El envío aceptado antes de la BAJA mantiene su historial.

La comprobación SQL y BAJA comparten el bloqueo transaccional, pero PostgreSQL no puede hacer atómico un POST externo: una BAJA que se registre **después de la última comprobación y antes de que Kommo reciba la petición** puede coincidir con el lanzamiento. Una solicitud que Kommo ya recibió no se puede cancelar por esta vía; HTTP 202 no acredita entrega. La mitigación reduce, pero no elimina, esa ventana.

El arnés usa PostgreSQL desechable sin red, conexiones independientes y Kommo simulado. Los resultados verificables deben consultarse en los checks del commit; ninguna simulación demuestra paridad productiva. La función Edge modificada y la nueva RPC requieren revisión y despliegue coordinados tras aprobación; el frontend por sí solo no instala esta protección. No se ha desplegado ni registrado la BAJA real.


## 22. Despliegue autorizado del PR #14 — detenido en fase 1 por respaldo pendiente

Verificación de 12/12/2026, 23:58 UTC. HEAD local: `a481be12dc95ea4ed2c5528ed4471206f019f3d5`, idéntico al main informado por el administrador. El diff de árbol entre HEAD y el commit técnico aprobado `549bf01eb67cdff4ac66cceb5b756a0c9ee57fed` está vacío; repositorio inicialmente limpio. No se ejecutó fetch/pull/merge: la versión fusionada ya está disponible aquí. Los cinco controles de Actions 49041402256 son referencias aportadas por el administrador; no se volvieron a ejecutar ni consultar en esta fase.

**Bloqueador:** no hay herramienta que consulte el inventario de respaldos recuperables de Lovable Cloud. La existencia y fecha del respaldo no se pueden confirmar desde aquí. Se solicitó al administrador el timestamp UTC del respaldo disponible para restaurar en More → Database → Manage → Backups. No se sustituye esa evidencia por Git, una huella de datos o la frecuencia nominal de respaldo. Conforme a la autorización, el avance se detiene antes de la fase 2.

### Evidencia inicial de solo lectura
- Historial inspeccionado: 33 entradas aplicadas; únicamente `0033_comercial_v5_baja_numero` pendiente. No se ejecutó reparación. La RPC nueva `verificar_antes_lanzamiento_qa_v5(uuid,uuid,uuid)` no existe en producción.
- SHA-256 del archivo aprobado: `ea42eab6e2dd1018c148532cacd2cc25ccc7a949876b94ddfb8d1ccf5a89737a`. No se aplicó ni el archivo ni su copia documental.
- Campaña `3f2629f3-02ff-409a-9580-865785a4929c`: aprobada, revisión 1. Destinatario `43001561-8fb9-4911-8477-9003548e3204`: solicitud_aceptada, intentos 1, HTTP_202, build histórico cf783ab32812; timestamps del envío intactos (07:55:36.674392 y 07:55:37.129427 UTC).
- Procesamiento `6b436b95-d3c6-4aab-a7bd-cf318a1f9701`: aceptado/HTTP_202. El incidente anterior `01a2691e-9b15-7bff-8ca6-ba549e97afe1` permanece con su revisión administrativa.
- QA `a67839ba-49a1-4763-8206-8ded8c14594a` y ventana `77385cdf-a57f-414d-87ad-12818340f821`: consumidas. Ventana anterior revocada; cero ventanas abiertas.
- Consentimientos comerciales 0; BAJA 0. Control `campanas_envio_habilitado` ausente (fail-closed); interruptor de código ENVIO_CAMPANAS_HABILITADO=false.
- V3: control `kommo_cumpleanos_automatica` ausente, no modificado. V4: CREACION_TRANSACCIONAL_HABILITADA=false. Promoción CUMPLEAÑOS inactiva, versión 1; ninguna modificación.
- Publicación leída: SHA `6a2220255594283484070344a6bde7c5db90c47c`, fecha `2026-12-12T07:50:31.89929Z`. No se solicitó otra publicación. El sello local previo de funciones sigue cf783ab32812; no se afirma que sea una nueva lectura del servidor desplegado.

Huellas MD5 de agregación JSONB completa, ordenada por ID (BAJA por mensaje_id), capturadas el `2026-12-12T23:58:39.451547Z` para comparación posterior; no son respaldos:

| Conjunto | Huella inicial |
|---|---|
| campanas | f474ea590c709cb8bb15d76262c1c280 |
| campana_destinatarios | 8a4e600f179361126c983f1f5325fbcc |
| campana_qa_autorizaciones | e7b567ab91c3854e90a5df1f8ee8fef4 |
| campana_qa_ventanas | e879a79ed9ad4b46210a1a8419a56aad |
| campana_qa_procesamientos | 8034597f1191cdbc933ce5929d6ea2c0 |
| clientes | 9c4fc9600b913ff98a28d4d06992e936 |
| alquileres | 7be29e549f783302217a019e1e72d64f |
| promociones | 72688c106e10c5f53d8d8773cbc354d0 |
| consentimientos_promocionales | d751713988987e9331980363e24189ce |
| consentimiento_bajas_v5 | d751713988987e9331980363e24189ce |

### Estado alcanzado y reanudación
**NO-GO temporal para desplegar y para registrar BAJA real.** Pendientes: evidencia de respaldo recuperable; repetir prechecks al reanudar; aplicar solamente 0033; revisar firmas/propietarios/SECURITY DEFINER/search_path/ACL efectivos; sellar y redesplegar únicamente kommo-campana-manual; comprobar la versión efectiva y la revalidación final; publicar y realizar QA administrativo sin escrituras. No se certifican permisos posteriores ni pantalla productiva corregida mientras esas fases no se hayan ejecutado.

Se acepta por autorización el riesgo residual documentado de concurrencia entre SQL final y POST, sin cambiar código ni salvaguardas. En esta fase no se aplicaron migraciones, no se redesplegó, no se publicó, no se registró BAJA, no se enviaron mensajes, no se abrieron ventanas ni se modificaron datos/interruptores/cron. Solo se guardó documentación y memoria de la autorización.


### Reanudación del 13/12/2026 — respaldo confirmado; aplicación de 0033 no iniciada

El administrador respondió a la pregunta de Backups: **12/12/2026 04:30:19 UTC**. Se acepta como evidencia administrativa del respaldo recuperable mostrado en Lovable Cloud; no se ejecutó restauración ni se certificó una recuperación de prueba. El bloqueo de respaldo queda resuelto.

Prechecks repetidos a las `2026-12-13T00:05:23.641077Z`: 33 entradas aplicadas, única pendiente 0033, RPC final aún ausente, cero ventanas abiertas, permiso general ausente, destinatario aceptado con un intento, consentimientos y BAJA en cero. Las diez huellas iniciales de la sección 22 coinciden exactamente con la nueva lectura. Código aprobado sin cambios; HEAD c0107d4 solo añade el acta y roadmap al main autorizado a481be1.

**Nuevo bloqueador antes de ejecutar fase 2:** el mecanismo documentado `lov_database.migration` crea una migración personalizada y después ejecuta las entradas pendientes. Su parámetro source_path no permite archivos dentro de drizzle/migrations. Las guías consultadas no documentan que enviar el mismo SQL por query reconozca y aplique exclusivamente una entrada Drizzle pendiente; la regla de reconocimiento byte-a-byte se refiere a supabase/migrations. Por eso no se puede garantizar desde la interfaz disponible la ejecución única de 0033, sin añadir otra entrada o repetir sus CREATE FUNCTION. La inspección confirma que solo 0033 está pendiente, pero no ofrece una acción de aplicación de esa entrada existente. Esta es una limitación del procedimiento disponible, no un defecto confirmado del SQL aprobado.

No se probó una llamada de escritura especulativa, no se utilizó psql para eludir el mecanismo de migraciones, no se editó el journal, no se creó una migración auxiliar vacía ni se copió/reaplicó la SQL documental. No se afirma que una llamada real haya fallado: el avance se detuvo por no poder establecer un procedimiento documentado que cumpla el alcance exacto.

**NO-GO operativo temporal:** queda pendiente una vía compatible para ejecutar la entrada existente 0033 exactamente una vez. Después siguen las verificaciones de permisos y huellas, sello/redespliegue de kommo-campana-manual, publicación y QA administrativo. No se llegó a ninguna de esas operaciones. La BAJA real permanece sin registrar y no autorizada en este turno. No hubo cambios de datos, envíos, aperturas, reset de intentos, cambios de Kommo, V3/V4/promociones/cron. No se repitieron pruebas unitarias ni QA de la interfaz porque el despliegue quedó detenido antes de modificarla.


## 23. Aplicación única 0033 + auxiliar 0034 y redespliegue (13/12/2026)

La autorización expresa permite una única llamada a `lov_database.migration` con nombre `comercial_v5_activar_pendiente_0033` y query exacto `SELECT 1;`. Precheck inmediato 00:19:17 UTC: 33 aplicadas, solo 0033 pendiente, hash aprobado intacto, cero ventanas abiertas y permiso general ausente. Respaldo confirmado administrativamente: 12/12/2026 04:30:19 UTC.

La llamada fue exitosa y confirmó aplicación de 0033 primero, después `0034_comercial_v5_activar_pendiente_0033`. No se repitió ninguna SQL ni se reconcilió/insertó historial manualmente. Historial inspeccionado después de guardar: **35 aplicadas, sin hallazgos ni pendientes**. Commit de aplicación: `9e5901b364af`.

- 0033: SHA-256 `ea42eab6e2dd1018c148532cacd2cc25ccc7a949876b94ddfb8d1ccf5a89737a`, when `1797114691000`.
- 0034: SQL exacto `SELECT 1;`, SHA-256 `17db4fd369edb9244b9f91d9aeed145c3d04ad8ba6e95d06247f07a63527d11a`, when `1797121164119`.
- Las últimas dos filas productivas corresponden a esos hashes; una entrada por migración. Comparación byte-exacta contra a481be1: SQL 0033 y las 34 entradas previas del diario intactas; únicamente 0034 añadida. Tipos generados actualizados por la herramienta.
- Las diez huellas de la sección 22 coinciden exactamente después de la aplicación: clientes, alquileres, promociones, campañas, destinatarios, autorizaciones QA, ventanas, procesamientos, consentimientos y BAJA.

### Funciones y permisos efectivos
Las cuatro funciones de 0033 son propiedad de postgres, SECURITY DEFINER y search_path=public. Los cuerpos leídos coinciden con las comprobaciones de BAJA aprobadas.

| Función | anon | authenticated | service_role |
|---|---|---|---|
| _v5_motivo_destinatario | no | no | sí |
| _v5_revocar_baja | no | no | sí |
| clientes_con_baja_v5 | no | sí (control admin interno) | sí (control admin interno) |
| verificar_antes_lanzamiento_qa_v5 | no | no | sí |

La última RPC es ejecutable solo por service_role entre roles de aplicación. La proyección mantiene su comprobación administrativa y no concede SELECT de la tabla privada.

### Función desplegada y pruebas
Únicamente `kommo-campana-manual` redesplegada, source SHA-256 `8908f2c5a7e1833e5c6951ffd2815a38431addc26da600e526bcddb5e1c0a4d9`. Sello generado antes de desplegar: build `9e5901b364af`, release `rc-2e-9e5901b364af-20261213T002021Z`, built_at `2026-12-13T00:20:21Z`. Commit del sello: `fe9061d`. GET administrativo real 200/RECURSOS_VERIFICADOS devuelve el build correcto, bot 209475, plantilla 145739, fuente 31554 y contacto 76347399; GET con credencial inválida 401. Logs boot efectivos 00:21:56/00:22:01 UTC confirman el mismo release. Ningún POST al procesador fue ejecutado.

El código aprobado y sus pruebas conservan orden: consumo atómico → verificar_antes_lanzamiento_qa_v5 → validación de tiempo → único POST. Pruebas: **1117/1117 de aplicación (89 archivos)**, **28/28 Deno de ventana**, arnés SQL real aislado OK (incluye BAJA antes/después de consumo, concurrencia, resultado incierto e indicadores). El arnés usa baseline reducido y Kommo simulado, no producción. Compilación automática OK. Revisión básica de seguridad actualizada sin hallazgos; no equivale a análisis profundo.

Navegador administrativo con sesión real y datos productivos en localhost: 1 solicitud aceptada, 0 entregas acreditadas, ventana consumida, procesamiento aceptado, apertura y envío deshabilitados. Cartera y RPC clientes_con_baja_v5 operativas. Resumen inferior fijo retirado; se muestra referencia a resultados por campaña. Ficha Kevin consultada: sin consentimiento comercial; formulario Registrar BAJA verificada y campos habilitados, sin llenar ni pulsar guardar. Las primeras comprobaciones fallaron por selectores/allowlist del script; corregidos únicamente en /tmp, no en la app, y ejecución final exitosa.

### Publicación solicitada y cierre
Publicación solicitada para el commit `a2785d0` (incluye PR #14 integrado, 0033/0034 y sello fe9061d). La herramienta confirmó programación, no finalización. URL esperada https://disfracesjulissa.lovable.app. Una visita pública única respondió HTTP 200 y mostró la pantalla de acceso, pero esto no acredita la nueva versión. La última lectura de publicación aún conserva SHA `6a2220255594283484070344a6bde7c5db90c47c`, fecha `2026-12-12T07:50:31.89929Z`; no se declara a2785d0 publicada hasta confirmación del servicio.

Cierre SQL de `2026-12-13T00:24:55.448287Z`: 35 entradas; exactamente una para cada hash/when de 0033 y 0034. Destinatario aceptado, un intento, timestamps originales intactos; QA consumida, procesamiento HTTP_202 aceptado, ventana consumida y anterior revocada. Cero ventanas abiertas, consentimientos y BAJA. Permiso general ausente, V3 control ausente, V4 código false y promoción CUMPLEAÑOS inactiva/v1. Los cuatro MD5 de cuerpos SQL calculados desde el archivo coinciden con producción.

**GO técnico** de migraciones, función y QA administrativo de solo lectura. **Registro BAJA real en espera**: confirmar primero publicación final y contar con autorización administrativa separada. No se registró BAJA ni hubo envíos, ventanas nuevas o cambios de Kommo/V3/V4/promociones/cron. La revisión básica de seguridad no sustituye un análisis profundo. La evidencia administrativa en navegador se obtuvo contra el backend productivo desde localhost, no en una sesión autenticada del dominio publicado.

## 24. QA final de persistencia y exclusión por BAJA (13/12/2026)

El administrador informó que registró la BAJA real desde la aplicación productiva. Este QA fue exclusivamente de lectura; no se repitió el registro, no se crearon autorizaciones o consentimientos, no se ejecutaron envíos/Salesbots ni se abrieron ventanas. Cierre de comprobaciones: `2026-12-13T00:38:40Z`.

### Persistencia y evidencia
- `consentimiento_bajas_v5` contiene exactamente **una fila total y una para la referencia** `f80ee454-7b39-4970-9f6d-e1ea538ae50b`; también hay una sola para el teléfono canónico y el contacto. No existen duplicados.
- Teléfono `+51964611716`, contacto `76347399`, recibido_at `2026-12-12T12:15:25Z`, origen `KOMMO_BAJA_ADMIN`. La evidencia guardada identifica la campaña QA V5 KEVIN v1, conversación 24383 y mensaje entrante de las 07:15:25 Perú, con contenido BAJA acreditado por captura del destinatario.
- `registrado_por=c9a0c5ca-554a-420d-8a2f-8a70ededc3dc`: perfil BALTREK COMPANY, rol `admin`, coincidente con la sesión administrativa utilizada para la lectura.
- Resultado `sin_consentimiento`, `revocados=0`, `qa_revocadas=0`: coherente con **cero consentimientos comerciales** y con la QA histórica ya consumida, no vigente.

### Exclusión real y preservación del cliente
Con la sesión administrativa real, `clientes_con_baja_v5` devolvió únicamente `41872a92-8369-403a-9fee-2b21cfae66b6` (Kevin). La clasificación V2 real devolvió `categoria=vip`, 9 contratos totales/12 m, sin motivos de revisión ni alertas. El cliente conserva `activo=true`, por lo que la BAJA promocional no lo archiva ni impide sus operaciones normales.

La proyección de cartera con los filtros de la campaña (`vip`, mes 10) produjo: 478 activos, **1 coincidencia, 1 excluido, 0 potenciales, 0 habilitados y 1 `baja_verificada`**; Kevin no aparece en `potencialesIds`. Esto acredita exclusión efectiva en la proyección, no solo la existencia del evento.

### Bloqueos SQL aislados e integridad histórica
`scripts/qa-503-pg-test/run.sh` terminó con `QA503 REAL SQL isolated suite OK`, sin FAIL, usando PostgreSQL 16 efímero, migraciones numeradas reales, datos sintéticos y Kommo simulado. Comprobó: nueva QA posterior a BAJA rechazada con `QA_BAJA_VIGENTE`; preparación con motivo `baja`; BAJA antes del consumo sin POST ni intentos; BAJA después del consumo y antes de la comprobación final sin POST; conservación del intento/QA consumida; imposibilidad de despachar otra vez tras la aceptación; carreras serializadas y referencia insertada una vez. No se llamaron funciones privadas productivas ni se hicieron escrituras para probar los rechazos.

El histórico productivo conserva exactamente **un destinatario `solicitud_aceptada`, un intento**, procesamiento HTTP_202 aceptado, QA `a67839ba-49a1-4763-8206-8ded8c14594a` consumida con el mismo resultado y ventana `77385cdf-a57f-414d-87ad-12818340f821` consumida. La ventana anterior del incidente permanece revocada. Hay **cero ventanas abiertas, cero consentimientos comerciales y cero configuraciones `campanas_envio_habilitado`**: ejecución general fail-closed.

Publicación confirmada por el servicio: **`b72b272941417f532505f0e3219588aada79578c`**, `published_at=2026-12-13T00:27:57.939341Z`, sin cambios pendientes en esa lectura. Incluye la documentación posterior a `a2785d0`.

**GO para el cierre funcional definitivo de Comercial V5.** Persistencia, idempotencia, exclusión de audiencia, bloqueos aislados, clasificación VIP, estado activo e integridad histórica satisfacen el alcance solicitado. HTTP 202 sigue significando solicitud aceptada, no entrega acreditada. No se modificaron datos, Kommo, V3, V4, promociones o cron, y no se publicó en este QA.
