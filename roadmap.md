## Incidencia V3: devoluciones programadas rechazadas (21/12/2026)
- [x] Auditoría de solo lectura del contrato 000911; informe en Archivos.
- [x] Verificaciones previas de solo lectura y matriz de impacto (21/12); corrección aún sin autorizar.
- [x] Corrección preparada sin instalar en `docs/incidencia-000911/preparado/` (cambio de una línea + 10 pruebas de seguridad); informe `docs/incidencia-000911/informe-autorizacion.md`.
- [x] Autorización de Kevin (21/12 19:53 UTC). Corrección `7efb23f` desplegada solo en `kommo-process-devoluciones` a las 19:54:27 UTC; ciclo de las 20:02 UTC autenticado: 000911 en `etapa_confirmada` (1 intento), Lead 66245203 en etapa 11.
- [x] Supervisar ciclos de devoluciones 20:17/20:32/20:47: HTTP 200, processed 0, 000911 conserva 1 intento; cumpleaños 20:51: única solicitud 78e0efc8…, lanzamiento 202 persistido y Edge 200; 29 exclusiones intactas. Informe `docs/incidencia-000911/informe-ejecucion.md`.
- [ ] Cierre funcional: confirmar entrega en conversación Kommo y recogida posterior de respuesta correlacionada 27/11 (aún bot_iniciado; confirmación de fecha administrativa). Espera revisión posterior, sin invocación manual.
- [ ] Discrepancia tarea 5: net._http_response 12674 agotó 5000 ms aunque Edge terminó 200 y Kommo aceptó 202; configuración declara 55000 ms. Diagnóstico separado pendiente; no cambiar tarea ni relanzar sin autorización.

## Lista desplegable de clientes (16/12/2026)
- [x] Ocultar inicialmente nombres y paginación; flecha única con búsqueda y filtros visibles.
- [x] Abrir automáticamente al buscar o cambiar Estado, Clasificación o tarjeta de categoría.
- [x] Cinco pruebas y comprobación en vista previa: flecha, búsqueda, filtros, teclado, selección y pantalla estrecha; sin publicación.

## Consentimiento comercial en la aceptación del contrato (15/12/2026)
- [x] Casilla opcional en las dos ventanas de firma, registro en servidor, constancia en PDF y consulta en la ficha.
- [x] Pruebas: 72 aisladas con SQL real (incluida concurrencia), 19 de pantalla y lógica, 1.178 de aplicación; capturas con datos sintéticos.
- [x] Kevin confirmó: con Cláusula 6 en NO no se ofrece la casilla.
- [x] Respuesta de Kevin (15/12/2026): tras revocación sin BAJA, sí se registra la nueva autorización.
- [x] Autorización de Kevin (15/12/2026 20:03 UTC) y respaldo confirmado; migración 0039 instalada.
- [x] Interruptor encendido (versión `0a39b45`), 1.178 pruebas en verde, publicación confirmada 20:13:21 UTC y acta `docs/comercial-v6-activacion-permanente.md`.
- [ ] Supervisar el primer contrato real con la casilla marcada (seguimiento operativo de Kevin).

## Cierre de usabilidad de la ficha comercial (15/12/2026)
- [x] Consentimiento comercial por WhatsApp con estado actual, fechas visuales e historial legible.
- [x] «Registrar solicitud de BAJA» con confirmación previa; validaciones intactas.
- [x] Herramientas de QA en sección técnica contraída; cartera real predeterminada en campañas.
- [x] Frecuencia anual sin cifra para historiales de menos de 90 días (solo presentación).
- [x] 15 pruebas nuevas y 1.159 de regresión en verde; publicación solicitada.

## Comercial V5 — QA final de BAJA (13/12/2026)
- [x] Validar por solo lectura persistencia, evidencia y ausencia de duplicados de la BAJA `f80ee454-7b39-4970-9f6d-e1ea538ae50b`.
- [x] Verificar exclusión efectiva, bloqueos SQL con pruebas aisladas, clasificación VIP y operatividad del cliente.
- [x] Confirmar integridad histórica, versión publicada `b72b272` y dictamen GO sin escrituras ni envíos.

## Comercial V5 — cierre BAJA y PR #14 (12/12/2026)
- [x] Contrastar campaña, destinatario, procesamiento, QA y ventanas: HTTP 202 persistido correctamente; destinatario `solicitud_aceptada`, intentos 1, QA y ventana consumidas.
- [x] Confirmar por solo lectura evento saliente Kommo 07:55:37 UTC y entrante 12:15:25 UTC en talk 24383; BAJA local ausente y cero consentimientos.
- [x] Reproducir lectura administrativa sin escrituras: indicador dinámico 1 aceptada; resumen inferior sigue en 0 por valores fijos, no por pérdida de persistencia.
- [x] Revisar PR #14/commit 3ef4959 y compatibilidad productiva de 0033; historial Drizzle consistente, firmas/ACL/RLS compatibles.
- [x] Correcciones definitivas del PR #14 disponibles en main a481be1; árbol idéntico al commit técnico aprobado 549bf01.
- [x] Merge ya disponible; prechecks de despliegue autorizado: 33 migraciones aplicadas, solo 0033 pendiente, cero ventanas abiertas, ejecución general apagada e histórico capturado.
- [x] Respaldo recuperable confirmado por el administrador: 12/12/2026 04:30:19 UTC; prechecks repetidos y diez huellas históricas idénticas.
- [x] Aplicar 0033 mediante auxiliar inocua 0034: 35 aplicadas, cero pendientes, SQL/metadatos originales intactos, permisos y diez huellas verificadas.
- [x] Redesplegar solo kommo-campana-manual, build 9e5901b364af; GET/logs efectivos, 1117 pruebas, 28 Deno, arnés SQL aislado y QA administrativo sin envíos.
- [x] Solicitar publicación del PR #14 integrado, versión a2785d0; visita pública HTTP 200.
- [x] Confirmar publicación final: versión `b72b272941417f532505f0e3219588aada79578c`, 13/12/2026 00:27:57 UTC (incluye a2785d0 y documentación posterior).
- [x] BAJA real registrada por el administrador y validada por solo lectura: referencia única, exclusión efectiva e histórico íntegro; no repetir el registro.

## Comercial V5 — incidente QA 503 (12/12/2026)
- [x] Correlacionar solicitud 07:19 UTC con logs Edge y pila PostgreSQL; rechazo 42501 antes del consumo y del POST Kommo.
- [x] Verificar versión del servidor, QA/destinatario intactos, cero consentimientos y eventos Kommo de solo lectura.
- [x] Cerrar preventivamente ventana exacta a las 07:20:57 UTC; verificar pantalla revocada y envío deshabilitado sin reintento.
- [x] Documentar causa, alcance de evidencia, brecha del arnés y propuesta mínima/regresiones en sección 18 del acta.
- [x] Autorización correctiva recibida: contexto privado, bloqueo persistente y revisión explícita sin apertura.
- [x] Corregir dependencias V5 y excluir QA de rutas generales; registro privado de procesamiento con consumo y revisión protegidos.
- [x] Pruebas: 63 comprobaciones SQL/integración con migraciones y clasificación reales, 26 Deno y 1100 de aplicación; segunda solicitud/recarga/API bloqueadas.
- [x] Aplicar exclusivamente corrección 0032; huellas productivas idénticas, incidente histórico privado añadido sin consumos.
- [x] Función efectiva 9e2a6a97a74e por GET real; UI bloqueada tras recargar, revisión cancelada sin escrituras.
- [x] Publicación 2f74eca confirmada 07:39:20 UTC; revisión final de entrada corregida cf783ab y arnés repetido en verde.
- [x] Entrada final cf783ab comprobada con Deno y sello cf783ab32812 confirmado en boot real 07:42:18 UTC.
- [x] Publicación definitiva 3998845 confirmada 07:43:54 UTC; migraciones consistentes (33). Cero ventanas abiertas/consumidas y destinatario pendiente/0.
- [x] Nueva prueba funcional realizada tras revisión administrativa y nueva ventana: HTTP 202 persistido, QA/ventana consumidas, un intento; evidencia remota saliente 07:55:37 UTC. Cierre y BAJA revisados en sección 20.

## Comercial V5 — ventana manual exclusiva (12/12/2026)
- [x] Lectura productiva: campaña aprobada v1, un destinatario pendiente/0 intentos, QA vigente sin consumir ni revocar, cero consentimientos y sin duplicado local del contacto/teléfono.
- [x] Auditar controles instalados: interruptor SQL global sin caducidad, alcance QA hasta 48 h y ausencia de revalidación temporal inmediatamente antes del POST; envío de código/UI apagado.
- [x] NO-GO de habilitación con las barreras actuales; no cambiar configuración, estado, autorización o destinatario. Documentar condiciones faltantes en la sección 16 del acta.
- [x] Corrección exclusiva implementada: campaña permanece aprobada, ventana privada ≤30 minutos, responsable, consumo atómico y permisos globales apagados.
- [x] Pruebas: 243 comprobaciones SQL aisladas, 20 Deno con Kommo simulado, 1096 pruebas de aplicación. Migración 0031 aplicada sin ventanas ni cambios en huellas de datos existentes.
- [x] Función desplegada y GET remoto real exitoso: bot/contacto/plantilla+review del canal; pantalla cerrada y diálogo cancelado verificados. API directa 400/403 y visitante 401 sin escrituras.
- [x] Publicación d58abbd confirmada 12/12/2026 07:11:55 UTC (02:11:55 Perú); HTTP 200. Ventanas 0, QA/destinatario/aprobación intactos; sin envíos.
- [x] Primer intento administrativo observado: HTTP 503 antes de consumo; ventana cerrada preventivamente. No reintentar; véase incidente QA 503.

## Comercial V5 — diagnóstico QA_IDENTIDAD
- [x] Confirmar por lectura identidad local/remota, teléfono histórico y único candidato de la campaña.
- [x] Explicación administrativa del rechazo preparada sin cambiar las validaciones ni la vinculación.
- [x] Pruebas: 1053/1053 de aplicación, 133 comprobaciones SQL aisladas y mensaje HTTP 400 interceptado en pantalla; diagnóstico y propuesta documentados.
- [x] Corrección SQL 0030 aplicada: normalización coherente V5, 206 comprobaciones SQL/1091 pruebas, integridad intacta y mensaje administrativo verificado sin registro.
- [x] Publicación final edf889f confirmada 11/12/2026 21:19:29 UTC; documentación y pruebas en GitHub.

## Comercial V5 — recursos Kommo vinculados (sin envíos)
- [x] Salesbot 209475 y plantilla 145739 (aprobada fuente 31554) verificados y vinculados; BAJA y procesamiento manual preparados.
- [x] Migraciones 0027/0028 aplicadas y función manual `kommo-campana-manual` desplegada (envíos apagados).
- [x] Pantalla de revisión/audiencia/aprobación en d49b20f; ejecución general y envío QA siguen deshabilitados.
- [x] Cierre técnico QA separado del consentimiento comercial: 127 comprobaciones aisladas, 1051 pruebas y revisión visual.
- [x] Migración 0029 aplicada y registro QA separado habilitado en 82248df; publicación confirmada a las 20:46:50 UTC, sin autorizaciones, consentimientos ni destinatarios creados.
- [x] Registro QA de Kevin, audiencia y aprobación realizados por el administrador; verificados por lectura el 12/12/2026. Interruptores de envío continúan apagados.
- [x] Primer envío QA confirmado sobre contacto 76347399: Kommo registra mensaje WABA saliente en talk 24383 a las 07:55:37 UTC; Kevin confirmó recepción. HTTP 202 no se reinterpreta como entrega por API.

## Comercial V5 — integración Kommo (preparada, sin envíos)
- [x] Auditoría Kommo de solo lectura, modelo, SQL `02` (69 comprobaciones aisladas), adaptador (9 Deno), suite 1012/1012.
- [x] Plantilla WABA promocional, Salesbot, migraciones y función manual instalados; interruptores de ejecución/envío apagados.

# Roadmap — tareas actuales

## Comercial V5 — ejecución general (15/12/2026)
- [x] Mantenimiento finalizado; estado productivo verificado por lectura.
- [x] Migración 0038: límite de frecuencia, cierre automático, proceso único por campaña.
- [x] Función `kommo-campana-ejecutar` desplegada (lotes en servidor, sin cron); sin sesión responde 401.
- [x] Interfaz: Ejecutar/Pausar/Reanudar/Cancelar/Continuar con confirmación, texto real, avance y textos corregidos.
- [x] Pruebas: 101 aisladas con SQL real y Kommo simulado (incluida concurrencia), 91 de servidor, 1.144 de aplicación.
- [x] Interruptor general apagado; V3, devoluciones, tareas 1/5/6 y 29 exclusiones intactas. Documento `docs/comercial-v5-ejecucion-general.md`.
- [x] `campanas_envio_habilitado = true` desde 15/12/2026 15:08:55 UTC; publicación 4325811 confirmada, Kommo verificado, sin tarea V5, V3/devoluciones/29 exclusiones intactas. Documento `docs/comercial-v5-activacion-permanente.md`.
- [ ] Primer envío general real supervisado: lo lanza un administrador autorizado; espera un cliente con consentimiento acreditado.

## Comercial V3 — plantilla aprobada y activación preparada (14/12/2026)
- [x] Consultar Kommo por GET: plantilla 145931, MARKETING/es, WABA 500319324233101, review approved para fuente 31554; bots V3/V5 activos.
- [x] Verificar controles apagados, 29 exclusiones intactas, duplicados, consentimiento, BAJA y ausencia de cron V3; documentar NO-GO por barreras de consentimiento/BAJA/OMITIR ausentes.
- [x] Recibir y preservar el JSON actual del Salesbot V3 validado en QA; no modificar Kommo ni lanzar mensajes.
- [x] Recibir el paso V5 probado (`send_message`, `template_id`, `chat_sources`) como referencia nativa.
- [x] Completar y validar el JSON nativo V3 con plantilla 145931/canal 31554, conservando captura, UUID, OMITIR, agradecimientos y errores; propuesta no aplicada en Kommo.
- [x] Implementar consentimiento exacto, BAJA, OMITIR con reingreso expreso y última reserva atómica; 18 Deno, 45 SQL y regresión sin mensajes.
- [x] Aplicar 0037, desplegar funciones, fijar plantilla 145931/canal 31554 y scheduler horario apagado; validar controles y 29 exclusiones.
- [x] Importación manual del JSON definitivo en Salesbot 209417 confirmada por Kevin; QA adicional fuera de ventana omitido expresamente por el responsable.
- [x] Activación permanente ejecutada: corte 15/12/2026 00:01:09 UTC, V3 y devoluciones habilitadas, tareas 5 y 6 activas sin duplicados, 29 exclusiones intactas.
- [ ] Primer envío operativo de cumpleaños con plantilla: espera el primer cliente con consentimiento acreditado y devolución nueva.

## Comercial V3 — operación definitiva preparada (14/12/2026)
- [x] Separar QA exacto (outbox+contacto) del modo operativo con corte; configuración inválida y registro automático quedan apagados.
- [x] Aislar claim/reconciliación de devolución QA en SQL, sin rescate global; conservar scheduler y automatización apagados.
- [x] Corregir progreso de cola antes del límite, exclusiones elegibles, 5xx inciertos y apagado antes de efectos remotos.
- [x] Pruebas específicas: 54 Vitest, 29 Deno y 24 comprobaciones SQL reales, incluidas tres carreras; Kommo solo lectura.
- [x] Revisión independiente corregida: fencing de reconciliación, 202 sin falso rechazo, cursor de respuestas y recuperación QA exacta.
- [x] Mensajería QA decidida: Alexis abrirá la ventana de 24 h escribiendo primero (sin plantilla).
- [x] Confirmar Lead 66146041 y contacto/teléfono QA; contrato todavía sin crear. A19145 sigue asociado a 63358519; verificación visual del destino pendiente.
- [x] Respaldo reciente confirmado por el responsable; SQL V3 aplicado y ambas funciones desplegadas apagadas, permisos/históricas/boot/401 verificados.
- [x] Repetir 54 Vitest, 29 Deno y arnés PostgreSQL16; confirmar pantallas e instrucciones con barreras de envío.
- [ ] QA integral real: espera autorización de comunicaciones contractuales y lanzamiento único, contrato/UUID nuevos y verificación visual de conversación/bot. Ventana confirmada hasta 15/12 10:07 Perú.
- [ ] Solicitar autorización separada para scheduler y modo operativo permanente tras QA aprobado.

## Comercial V5 — despliegue controlado
- [x] Prechecks de esquema, permisos, integridad y SQL aislado.
- [x] Aplicar migración autorizada sin datos de prueba; verificar esquema e históricos.
- [x] Habilitar almacenamiento administrativo y distinguir consentimiento/exclusiones sin envíos.
- [x] Pruebas completas y QA administrativo de solo lectura; persistencia con datos sintéticos fuera de producción.
- [x] Documentar y guardar versión administrativa eeacb18; publicación solicitada y estado consultado.
- [x] Confirmación pública de 82248df: published_at 2026-12-11T20:46:50.529821Z, SHA completo coincidente y web HTTP 200.

## Comercial V5 — mejora UX, segmentación y almacenamiento preparado
- [x] Tres pestañas conservando cliente, filtros y formularios.
- [x] Segmentar cartera real con V2 y cumpleaños, separando potencial y autorización.
- [x] Preparar SQL y conexión de campañas/consentimiento sin aplicar en producción.
- [x] Pruebas de interfaz y reglas: 995/995; SQL preparado: 26 comprobaciones en PostgreSQL aislado; compilación OK y documentación.
- [x] Almacenamiento aplicado y habilitado; recuperación certificada en PostgreSQL aislado y UI interceptada.
- [ ] Certificar guardado/recuperación tras cerrar sesión con registro productivo QA: requiere autorización separada para datos de prueba.

## Comercial V5 — campañas en simulación
- [x] Desactivar promoción QA exacta sin usos; conservar su historial y condiciones.
- [x] Restaurar cumpleaños de ALEXIS CASAS a 05/10 tras confirmación del titular; 10/12 fue exclusivamente QA y la corrección quedó auditada (revisión 3).
- [x] Auditoría de consentimiento, clasificación, promociones y capacidades Kommo.
- [x] Sección administrativa de borradores y audiencia sintética sin persistencia productiva.
- [x] Motor seguro: 42 pruebas V5, suite 970/970 y flujo interactivo admin con 0 escrituras.
- [x] Modelo/arquitectura documentados y limitaciones; sin publicación ni migraciones V5.
- [x] Persistencia administrativa y segmentación real habilitadas sin ejecución.
- [ ] Ejecución futura: requiere canal/plantilla/destinatario y correlación de entrega acreditados en Kommo; no habilitada.

## Comercial V3 — automatización cumpleaños
- [x] Documentar QA integral 10/12/2026 y flujo automático (apagado).
- [x] Cierre técnico simulado: registro automático deshabilitado por procedencia no verificable; 51 pruebas.
- [ ] QA funcional con contrato/devolución: pospuesto por Baltrek.
- [ ] Plantilla aprobada de WhatsApp para conversaciones fuera de la ventana de 24 h: decisión de Baltrek.

## FASE 2F-5G.1D
- [x] Verificar alcance accesible de Git Sync: conexión/rama/estado externos no consultables por el agente; referencias internas no prueban conexión.
- [x] Preparar procedimiento de copia externa y pruebas solo mocks sin red, sin implementar ni repetir caracterizaciones.
- [x] Precisar archivos/tests B1–B5, dependencia SQL y prioridad B2/B3/B5; entregar dictamen y paso manual mínimo en docs/fase-2f-5g1d-aislamiento.md.
- [ ] Habilitar aislamiento: requiere evidencia manual de Git Sync o exportación oficial y autorización separada; no crear ramas/copia todavía.

## FASE 2F-5G.1B
- [x] Auditar carreras concretas y cobertura real de las 747 pruebas; confirmar índices/RPC reales solo lectura.
- [x] Añadir diez pruebas concurrentes/de fallos deterministas sin editar funciones que se despliegan automáticamente.
- [x] Suite 757/757; compilación/typecheck automáticos build OK.
- [x] Entregar cinco brechas reproducidas, propuesta mínima y NO-GO en docs/fase-2f-5g1b-concurrencia.md; inbound OFF y piloto consumido verificados solo lectura.
- [ ] Corregir funciones: bloqueado por despliegue automático expresamente prohibido; migraciones solo propuestas.

## FASE 2F-5G.1
- [x] Preparar configuración continua fail-closed, corte explícito y autenticación interna sin activar cron.
- [x] Reutilizar procesamiento con exclusión histórica, singleton persistente, validación remota y kill-switch; documentar límites de atomicidad.
- [x] Corregir consumo del piloto y añadir monitoreo administrativo sin datos sensibles en código, no desplegado.
- [x] Ejecutar suite completa y corregir errores de typecheck automático.
- [x] Entregar arquitectura, riesgos, release previo y procedimiento gradual sin activar producción en docs/fase-2f-5g1-automatizacion.md.
- [ ] Certificación automática productiva: bloqueada hasta autorización de despliegue/QA y cierre de concurrencia transaccional documentada; no activar.

- [x] Verificación técnica: 662 pruebas, typecheck, build
- [x] Release en funciones Kommo + cron activo + inbound apagado
- [x] Alcance de publicación: 9 archivos esperados, sin cambios desconocidos
- [x] Validación visual: selector teléfonos, paginación, estados Kommo
- [x] Decisión: GO
- [x] Publicación controlada (una sola vez)
- [x] Verificación post-publicación en URL pública
- [x] Informe final entregado

## FASE 2F-5F.6 — detenida
- [x] Confirmar evento pendiente con cero intentos, sesión admin autorizada y release esperado.
- [x] Confirmar ausencia de cliente por Contact ID, prerreserva y contratos para el Lead; cron solo de salida.
- [x] Apagar ambos interruptores mediante recreación explícita en false, sin ejecutar procesador.
- [x] Procesamiento único y auditoría del cliente: completados bajo autorización 2F-5F.6G con control privado verificable.

## FASE 2F-5F.6A
- [x] Añadir diagnóstico administrativo aislado, sin modificar procesamiento ni interruptores.
- [x] Ejecutar suite: 692 pruebas; compilación automática sin errores (typecheck independiente no ejecutado por restricción del entorno).
- [x] Certificar diagnóstico desplegado: OFF/OFF, Lead coincide, procesamiento piloto no permitido; visitante rechazado.
- [x] Prechecks GET Kommo: embudo/etapa/principal correctos, CE válido con ceros, teléfono válido; cero coincidencias exactas activas y cero contratos/prereservas.
- [x] GO para solicitar nueva autorización de procesamiento; evento intacto, no procesado.

## FASE 2F-5F.6B — detenida
- [x] Prechecks finales de identidad, evento, sesión, contratos y cron.
- [x] Intentar encender solo aislamiento; diagnóstico real siguió apagado: detener antes de activar alta o POST.
- [x] Restaurar piloto en false y certificar diagnóstico final OFF/OFF.
- [x] Auditar: evento pendiente con cero intentos; cero clientes, prerreservas, alquileres y envíos asociados; cron intacto.
- [x] Propagación sustituida por control privado en PostgreSQL en 2F-5F.6F; no se reintentó esta fase.

## FASE 2F-5F.6D — completada
- [x] Actualización de secretos certificada vía formulario seguro (ON/OFF reconocidos al instante).

## FASE 2F-5F.6E — NO-GO
- [x] Diagnóstico tras update manual del usuario: piloto seguía apagado; NO-GO sin corrección automática.

## FASE 2F-5F.6F — completada
- [x] Control del piloto migrado a app_internal_config (`kommo_piloto_inbound`, service-only), fail-closed, con Lead+evento exactos, caducidad, consumo CAS y revalidación antes del claim y del alta.
- [x] Diagnóstico administrativo lee el control de PostgreSQL; desplegado rc-2e-8040656c3fee-20261023T185516Z con piloto OFF verificado.
- [x] Evento ejecutado una sola vez con autorización expresa 2F-5F.6G.

## FASE 2F-5F.6G — completada
- [x] Prechecks finales: evento pendiente/0, identidad remota válida sin coincidencias, autorización no consumida/vigente, diagnóstico admin y capacidad de apagado comprobados.
- [x] Diagnósticos reales: aislamiento ON/alta OFF y luego ON/ON, Lead y UUID exactos, release rc-2e-8040656c3fee-20261023T185516Z.
- [x] Una sola solicitud HTTP con sesión autorizada: 200, evento procesado/1; apagado inmediato OFF/OFF certificado, consumo conservado (2026-10-23T19:22:34.761Z).
- [x] Cliente a7d450ed-85cd-4182-935f-062f936c2a55, CE texto exacto con ceros y teléfono E.164; identidad única.
- [x] Prerreserva 3165c1b0-6929-4926-b09b-2fb38462429a asociada, requiere_revision por dirección/recoge/devuelve/SKU; visible en UI autenticada.
- [x] Sin contratos/envíos del Lead ni otros eventos tocados; Lead remoto y cron intactos. No se inició 2F-5G: automatización continua no autorizada ni certificada.

## Comercial V3 — reutilización controlada del Lead QA 63358519
- [x] Determinar si Kommo permite verificar de forma fiable que no existe una ejecución anterior activa del Salesbot 209417: no la expone; lanzamiento y parada son tareas asíncronas sin acuse de finalización.
- [x] Mantener `lead_reutilizado` y documentar el NO-GO; no se implementó una excepción que haría ambigua la correlación UUID.
- [x] Ejecutar las 14 pruebas existentes de parseo/correlación y comprobar que la solicitud previa sigue cancelada e íntegra.
- [x] Documentar el resultado sin publicar, sin lanzar el Salesbot y sin enviar mensajes; no había corrección de QA elegible para publicación.

## Comercial V4 — Promociones
- [x] Etapa 1: auditoría, tablas, motor, sección admin, pruebas (docs/comercial-v4-promociones.md)
- [x] Integración con contratos desarrollada y probada en PostgreSQL aislado (docs/comercial-v4-promociones.md, etapa 2)
- [x] Cierre técnico: compatibilidad, correcciones, borrado transaccional, PDF verificado, procedimiento de despliegue
- [ ] Aplicar SQL 01/02/03 en remoto, conectar admin-delete-cliente y activar — espera autorización específica
- [ ] Aprobación de reglas comerciales y política de anulación
