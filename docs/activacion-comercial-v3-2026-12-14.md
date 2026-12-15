# Activación operativa V3 y avance comercial V1–V5 — 14/12/2026 (Lima)

## Alcance y fuentes
Actualiza el [acta consolidada del 13/12](https://github.com/baltrekconsultoria/disfracesjulissa/blob/docs/cierre-comercial-v5-20261213/docs/avance-comercial-v1-v5-2026-12-13.md), consultada directamente. Fuente de producción: informes de Lovable y evidencias de QA aportadas por Baltrek el 14/12; no se consultó ni modificó producción al redactar esta acta. La versión exacta del último despliegue no fue informada. Se omiten datos personales.

## Estado consolidado
| Incremento | Situación | Pendientes |
|---|---|---|
| V1 cumpleaños manual | Publicado, QA funcional aprobado | Ratificación del cliente |
| V2 clasificación | Publicado, QA funcional aprobado | Ratificación de reglas |
| V3 cumpleaños WhatsApp | Automatización y devoluciones activas | Primer caso operativo con nueva plantilla; consentimiento |
| V4 descuentos | Núcleo transaccional aprobado y habilitado para contratos con promoción | Reserva WhatsApp con Lead nuevo; ratificación de reglas |
| V5 campañas | QA funcional aprobado; ejecución general apagada | Consentimiento, autorización de campañas, activación; auditoría aplazada |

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
- Cero consentimientos acreditados y una BAJA al corte. No se crearon consentimientos ni envíos de prueba; V5 general apagado.
- Barreras: consentimiento vigente para número exacto y finalidad; BAJA, OMITIR (solo consentimiento expreso posterior puede superar omisión, no BAJA), cumpleaños existente, duplicidad por devolución/cliente/solicitud/Lead. Revalidación inmediata antes del único lanzamiento, también ruta manual; no repetir inciertos. La lectura final no elimina completamente la carrera con una revocación externa posterior.
- Pruebas reportadas: 1132 regresión, 37 específicas de procesadores al activar; previamente 18 Deno V3, 45 comprobaciones SQL aisladas incluyendo cuatro carreras. Compilación OK. No equivalen a observación de primera ejecución programada o entrega de nueva plantilla.

## Operación y contingencias
Personal registra consentimiento comercial real desde Clasificación de cartera > cliente > Consentimiento promocional (teléfono, origen, evidencia, versión y fecha). No conceder de oficio. Registrar devolución normal; sistema procesa automáticamente si corresponde. Administrador revisa Cumpleaños pendientes, contrasta conversación original, confirma DD/MM; no sobrescribe fecha existente. OMITIR impide nuevas solicitudes salvo nueva autorización expresa válida; BAJA debe registrarse y respetarse centralmente. Sin consentimiento no se envía cumpleaños.
Supervisar primer ciclo de ambos schedulers y primer caso elegible: nueva devolución posterior al corte, una sola solicitud, entrega real en Kommo/WhatsApp, respuesta candidata, confirmación administrativa. Si hay incertidumbre, detener sin repetir. Emergencia: apagar controles principales de cumpleaños y devoluciones, ambos schedulers y pausar tareas 5 y 6; mantener cola ordinaria intacta. No rearmar resultados inciertos. No liberar exclusiones históricas.

## V4 y QA general
Contrato 000908: alquiler S/70, descuento S/7, neto S/63, pagos S/30 + S/33, saldo cero, garantía DNI, PDFs aceptado/recibí consistentes, uso anual único; segundo beneficio bloqueado. Reserva WhatsApp quedó en revisión por reutilización de Lead con ENTREGA marcada; cierre administrativo conservó fallo y no enviado. Recibí sí confirmado y mensaje recibido. Devolución local completada, excluida del procesamiento histórico. Contrato 000907 sin descuento anulado, pago S/30 conservado. Regularización financiera pendiente: S/163 registrados en tres contratos QA (70+30+63); determinar si reales/simulados/devueltos antes de anular movimientos. No generar deuda artificial ni liberar beneficios.
QA general automático aprobado; faltan verificaciones manuales de roles/primera confirmación nueva pestaña. Reglas comerciales y aceptación del cliente pendientes.

## V5 y entrega
QA envío, recepción y BAJA aprobado anteriormente, no implica permiso general. 97 lanzamientos históricos observados en contador Kommo; auditoría explícitamente aplazada, contador no prueba entrega. No activar campañas sin consentimiento acreditado y aprobación por campaña. Pendientes: procedimiento de consentimiento/BAJA, activación V5, reserva V4 con Lead nuevo, regularización financiera, manual y capacitación, ratificación/entrega formal. No declarar cierre total.
Esta rama es documental; no modifica código, configuración, cron ni producción.
