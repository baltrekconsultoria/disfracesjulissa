# Cierre técnico comercial V1–V5 y plan de entrega — 15/12/2026 (Lima)

## Alcance y fuentes
Consolida y actualiza el [acta V1–V5 del 13/12](https://github.com/baltrekconsultoria/disfracesjulissa/blob/docs/cierre-comercial-v5-20261213/docs/avance-comercial-v1-v5-2026-12-13.md) y el [acta de activación V3 del 14/12](https://github.com/baltrekconsultoria/disfracesjulissa/blob/docs/activacion-comercial-v3-20261214/docs/activacion-comercial-v3-2026-12-14.md), esta última consultada directamente. Fuentes nuevas: informes de Lovable «Ejecucion_general_Comercial_V5.md» y «Activacion_permanente_Comercial_V5.md» del 15/12 aportados por Baltrek. Evidencia de producción y pruebas reportada por Lovable, no reproducida en esta acta. No se alteran datos personales ni configuración productiva.

## Estado consolidado
| Incremento | Estado técnico | Pendiente de validación/entrega |
|---|---|---|
| V1 cumpleaños manual | Publicado, QA funcional aprobado | Ratificación y capacitación |
| V2 clasificación | Publicado, QA funcional aprobado | Ratificación de reglas |
| V3 cumpleaños WhatsApp | Activado y programado | Primer envío con nueva plantilla y confirmación en pantalla operativa |
| V4 promociones | Núcleo transaccional aprobado y habilitado para contratos con promoción | Reserva WhatsApp con descuento y Lead nuevo; ratificación de reglas |
| V5 campañas | Activado, ejecución manual por lotes en servidor | Verificación visual admin y primera campaña general real |

Cierre de implementación técnica reportado; no constituye conformidad del cliente ni cierre de observaciones. V1 conserva registro DD/MM sin año; V2 conserva precedencia y ventana de clasificación documentadas en el acta del 13/12.

## QA integral V3
Contrato QA 000906: reserva, recepción, pago total, devolución de seis piezas, transición Kommo a etapa 11 y agradecimiento recibido. Primer intento bloqueado antes del PATCH porque Kommo omitía el campo no marcado; corregido para interpretar ausencia como no marcado. Segundo intento confirmó una transición exitosa, sin reintentar resultados inciertos. Solicitud única, respuesta 15/12, candidato y confirmación administrativa con persistencia en ficha y origen WhatsApp. Este QA usó texto libre en ventana abierta, no la nueva plantilla. Se implementó aislamiento exacto QA, vencimiento de control, revalidación previa al lanzamiento y protección contra carreras.

Pestaña Clientes y promociones > Cumpleaños pendientes publicada; acceso administrativo, búsqueda, historial, revisión del Lead/conversación, confirmación sin sobrescritura. La confirmación directa en esta nueva pestaña no se probó con candidato real; el QA previo usó pantalla de prueba. La API disponible no acredita autoría/texto/ediciones: revisión de conversación original obligatoria.

## Activación productiva
Autorización explícita del responsable: omitir QA adicional fuera de 24 horas y activar. GO operativo reportado por Lovable, con riesgo residual de primera entrega de plantilla no validada.
- Activación 2026-12-15 00:01:23 UTC (14/12/2026 19:01:23 Lima).
- Corte histórico 2026-12-15 00:01:09.409845 UTC (14/12 19:01:09.409845 Lima).
- Bot 209417, plantilla dj_solicitud_cumpleanos_v1 ID 145931, Marketing, español, revisión 78107, WABA 500319324233101, canal 31554, contacto principal. JSON sustituido por usuario: send_message inicial con plantilla/canal; cierre send_external_message con canal; UUID 3914877, respuesta 3914879, acuse 3914881, lógica OMITIR y validación de formato conservadas. Acuse previo al envío no acredita entrega; tampoco HTTP 202. Disparadores independientes V3/V5 retirados según capturas.
- Modo operativo permanente; registro automático false, vigencia 48 h.
- Tarea 5 kommo-cumpleanos-auto-hourly: minuto 51 de cada hora. Tarea 6 kommo-process-devoluciones-quarter-hourly: cada 15 minutos. kommo-retry-queue intacta; sin duplicados según informe.
- Procesadores activos, sin trabajo pendiente. 29 devoluciones en revision_manual/EXCLUSION_PERMANENTE, cero intentos. Cinco solicitudes históricas, ninguna abierta; cero históricas elegibles.
- Cero consentimientos acreditados y una BAJA al corte. No se crearon consentimientos ni envíos de prueba; V5 general estaba apagado al corte del 14/12; activado el 15/12 según sección V5.
- Barreras: consentimiento vigente para número exacto y finalidad; BAJA, OMITIR (solo consentimiento expreso posterior puede superar omisión, no BAJA), cumpleaños existente, duplicidad por devolución/cliente/solicitud/Lead. Revalidación inmediata antes del único lanzamiento, también ruta manual; no repetir inciertos. La lectura final no elimina completamente la carrera con una revocación externa posterior.
- Pruebas reportadas: 1132 regresión al activar V3, 37 específicas de procesadores al activar; previamente 18 Deno V3, 45 comprobaciones SQL aisladas incluyendo cuatro carreras. Compilación OK. No equivalen a observación de primera ejecución programada o entrega de nueva plantilla.

## Operación y contingencias
Personal registra consentimiento comercial real desde Clasificación de cartera > cliente > Consentimiento promocional (teléfono, origen, evidencia, versión y fecha). No conceder de oficio. Registrar devolución normal; sistema procesa automáticamente si corresponde. Administrador revisa Cumpleaños pendientes, contrasta conversación original, confirma DD/MM; no sobrescribe fecha existente. OMITIR impide nuevas solicitudes salvo nueva autorización expresa válida; BAJA debe registrarse y respetarse centralmente. Sin consentimiento no se envía cumpleaños.
Supervisar primer ciclo de ambos schedulers y primer caso elegible: nueva devolución posterior al corte, una sola solicitud, entrega real en Kommo/WhatsApp, respuesta candidata, confirmación administrativa. Si hay incertidumbre, detener sin repetir. Emergencia: apagar controles principales de cumpleaños y devoluciones, ambos schedulers y pausar tareas 5 y 6; mantener cola ordinaria intacta. No rearmar resultados inciertos. No liberar exclusiones históricas.

## V4 y QA general
Contrato 000908: alquiler S/70, descuento S/7, neto S/63, pagos S/30 + S/33, saldo cero, garantía DNI, PDFs aceptado/recibí consistentes, uso anual único; segundo beneficio bloqueado. Reserva WhatsApp quedó en revisión por reutilización de Lead con ENTREGA marcada; cierre administrativo conservó fallo y no enviado. Recibí sí confirmado y mensaje recibido. Devolución local completada, excluida del procesamiento histórico. Contrato 000907 sin descuento anulado, pago S/30 conservado. Regularización financiera pendiente: S/163 registrados en tres contratos QA (70+30+63); determinar si reales/simulados/devueltos antes de anular movimientos. No generar deuda artificial ni liberar beneficios.
QA general automático aprobado; faltan verificaciones manuales de roles/primera confirmación nueva pestaña. Reglas comerciales y aceptación del cliente pendientes.


## V5 — ejecución general y activación
- Migración 0038_comercial_v5_09_ejecucion_general.sql, equivalente a docs/comercial-v5/sql/09_ejecucion_general.sql, según informe de implementación. Función kommo-campana-ejecutar; arrendamiento con vencimiento en campana_ejecuciones; cadena de lotes de aproximadamente 45 s independiente del navegador. Sin programación por fecha ni cron V5. Si se corta la cadena, administrador usa Continuar procesamiento.
- Publicación versión 4325811: 15/12/2026 15:00:06 UTC; sitio público HTTP 200 según informe. Procesador e1e58bf9a8ae. Lectura Kommo 15:08:10 UTC: bot 209475, plantilla Marketing 145739, canal 31554 verificados. La plantilla fija es el texto efectivo; nota interna no se envía. Un descuento específico exige otra plantilla aprobada.
- Autorización 15:07 UTC; activación efectiva 15:08:55 UTC (10:08:55 Lima) del 15/12/2026 mediante clave privada campanas_envio_habilitado=true. No se ejecutó campaña ni se crearon consentimientos o mensajes.
- Administrador inicia campaña aprobada y vigente, aprobación vinculada a versión, audiencia, plantilla y promoción; confirmación de destinatarios y texto efectivo. Editar invalida aprobación. Procesador reserva y revalida consentimiento del número exacto, BAJA/revocación, identidad/duplicados, clasificación y frecuencia; comprueba que todos los teléfonos del contacto Kommo correspondan al consentido; revalidación final antes del POST. Una solicitud aceptada o incierta jamás se reenvía. Excepción documentada: HTTP 429 acreditado como rechazo sin aceptación puede volver a pendiente; no confundir con reintento de incertidumbre.
- Frecuencia 30 días por defecto, administrable entre 1 y 365, no desactivable. Cuenta solicitudes aceptadas/acreditadas/inciertas/en curso de otras campañas para cliente, contacto o número. Límite técnico de audiencia 5000. Pausa/cancelación detiene no enviados; lo aceptado no puede retirarse. Pausa automática ante incidencias, interruptor apagado, vigencia/recursos/aprobación modificados. Recuperación: reserva sin solicitud vuelve a pendiente; posible solicitud queda incierta.
- Pruebas reportadas: 101 comprobaciones PostgreSQL aisladas con Kommo simulado e incluyendo concurrencia, 91 servidor Deno, 1144 aplicación Vitest, conjuntos previos V5 en verde. Sin sesión se verificó 401. No se verificó pantalla real con administrador ni ejecución general real.
- Al activar: 2 campañas (una archivada y otra QA aprobada, sin pendientes y único destinatario ya aceptado con BAJA); 0 ejecuciones, 0 consentimientos y 1 BAJA. No archivar campaña QA sin autorización administrativa. Tareas 1, 5 y 6 intactas; 29 exclusiones de devolución con 0 intentos; cinco solicitudes V3 (2 confirmadas, 3 canceladas).
- Coste estimado por Lovable: cero procesamiento V5 en reposo; aproximadamente 4 operaciones BD y 2 llamadas Kommo por destinatario. 100 destinatarios estimados 2–3 min, 1000 20–25 min; no son mediciones productivas ni compromisos de tiempo.
- Emergencia: Gestionar > Pausar/Cancelar; globalmente TI pone campanas_envio_habilitado=false o elimina clave. No afectar V3/devoluciones. BAJA se registra manualmente al observar conversación; riesgo residual entre lectura final y POST externo. Aceptación Kommo no acredita entrega/lectura. Disparadores independientes retirados según capturas previas; no verificados por API. Auditoría de 97 lanzamientos históricos explícitamente aplazada, no inferir entregas ni ausencia de ellas.

## Punto 5 — QA de entrega y documentación funcional
5.1 Activación V5 completada según informe. 5.2 Formalizar consentimiento voluntario específico para WhatsApp, número y finalidades, evidencia y fecha; validar texto con cliente. Alquiler no condicionado a consentimiento; BAJA registrada de inmediato; OMITIR no equivale a consentimiento. 5.3 Regularización de S/163 de pruebas pendiente de determinar naturaleza de pagos y tratamiento aprobado. 5.4 Manual V3 PDF ya elaborado; manuales V1–V2, V4 y V5 pendientes de capturas. 5.5 Esta acta consolida documentación técnica; rama documental, pendiente revisión/merge. 5.6 Capacitación y conformidad pendientes.

### Protocolo propuesto de QA visual (sin nuevas escrituras)
- Acceder con administrador autorizado. Capturar menú Clientes y promociones y pestañas. Ocultar DNI, teléfonos, nombres, documentos y datos de terceros antes de compartir.
- V1–V2: ficha comercial, cumpleaños DD/MM y origen, clasificación, filtros, indicadores, detalle y alertas. Abrir formularios sin guardar ni sobrescribir fechas; no alterar clasificación.
- V3: pestaña Cumpleaños pendientes, historial y filtros; si no hay candidato real, no fabricarlo. Manual previo identifica captura de confirmación de pantalla QA. Primer caso elegible real se supervisa separadamente.
- V4: lista y formulario de promoción sin guardar; simulación/contrato existente con descuento y PDF anonimizado. No crear contrato ni consumir beneficio para una captura. Reserva con Lead nuevo sigue como observación.
- V5: pestaña Campañas, frecuencia actual, formulario Nueva campaña sin guardar, Gestionar campaña existente y métricas, consentimiento y BAJA desde ficha sin registrar. No ejecutar ni reanudar campaña, ni aprobar una audiencia artificial; 0 consentimientos al corte. Si no hay evidencia de pantalla de preparación/aprobación/confirmación, usar pruebas simuladas identificadas o dejar paso textual pendiente de captura.
- Verificar sesión operativa sin privilegios administrativos usando cuenta existente autorizada, sin cambiar permisos. No realizar pruebas de envío ni registrar consentimientos ficticios.
- Registrar por caso: pantalla, rol, acción, esperado/observado, evidencia anonimizada y PASS/FAIL/NO EJECUTADO. Diferenciar visualización de ejecución funcional y de aceptación del cliente.

### Criterios de entrega
Manuales funcionales con capturas reales anonimizadas, procedimiento de consentimiento/BAJA validado, capacitación a usuarios y responsables, acta de conformidad con alcance, fecha, observaciones y responsables; seguimiento de primer caso V3 y primera campaña pequeña V5 con consentimiento real. No declarar cierre financiero ni QA de reservas V4 sin evidencia. No modificar producción como parte de esta documentación.
