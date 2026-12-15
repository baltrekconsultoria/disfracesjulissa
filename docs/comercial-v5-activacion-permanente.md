# Comercial V5 — Activación permanente del envío general

**Autorización:** Kevin Ramos, 15/12/2026 15:07 UTC (10:07 Lima).
**Activación efectiva:** 15/12/2026 **15:08:55 UTC** (10:08:55 Lima).

## 1. Evidencia

| Comprobación | Resultado |
|---|---|
| Publicación de la interfaz | Finalizada 15/12/2026 15:00:06 UTC, versión `4325811`, sin cambios pendientes; sitio público HTTP 200 |
| Kommo (lectura en vivo 15:08:10 UTC) | `RECURSOS_VERIFICADOS`: Salesbot 209475, plantilla 145739, canal WhatsApp 31554; procesador `e1e58bf9a8ae` |
| Interruptor privado | `campanas_envio_habilitado = true`, creado 15:08:55 UTC (antes ausente) |
| Límite de frecuencia | 30 días (valor por defecto; editable 1–365 por el administrador en la pestaña Campañas) |
| Acceso al procesador sin sesión de administrador | Rechazado (401 `NO_AUTENTICADO`) |
| Campañas existentes | 1 archivada (prueba de almacenamiento) y 1 aprobada (QA V5 KEVIN) con 0 pendientes: su único destinatario ya está en `solicitud_aceptada` y el número tiene BAJA |
| Ejecuciones en curso | 0 |
| Consentimientos / BAJA | 0 / 1 (sin cambios) |
| Tareas programadas | Solo 1 `kommo-retry-queue`, 5 `kommo-cumpleanos-auto-hourly`, 6 `kommo-process-devoluciones-quarter-hourly`; ninguna para V5 |
| V3 y devoluciones | Configuración sin cambios desde 15/12 00:01:23 UTC; 29 devoluciones en revisión manual con 0 intentos; 5 solicitudes (2 confirmadas, 3 canceladas) |

Durante la activación no se ejecutó ninguna campaña, no se envió ningún mensaje y no se creó ningún consentimiento ni campaña.

## 2. Configuración definitiva

- Envío general: **habilitado**. Ejecución **manual**, iniciada por un administrador; lotes procesados en servidor; sin tarea periódica.
- Cada ejecución exige: campaña aprobada y vigente (la aprobación queda ligada a versión, audiencia, plantilla y promoción), sesión de administrador, confirmación explícita con el número exacto de destinatarios y plantilla verificada en Kommo en ese momento.
- Controles activos por destinatario: consentimiento vigente del número actual, BAJA y revocación, teléfono o contacto compartido, clasificación excluida o en revisión, límite de frecuencia entre campañas, un único intento por campaña, resultado incierto nunca reintentado.
- Ninguna campaña puede iniciarse sola: no existe programación por fecha ni tarea periódica de V5.
- BAJA: registro manual en la ficha del cliente.

## 3. Procedimiento de emergencia

1. **Una campaña:** pestaña Campañas → Gestionar → **Pausar** (conserva pendientes) o **Cancelar** (definitivo). Surte efecto antes del siguiente destinatario.
2. **Todas las campañas:** apagar el interruptor privado `campanas_envio_habilitado` (cambiar su valor a `false` o eliminarlo). Requiere al equipo técnico; se comprueba antes de cada envío y pausa las campañas en curso.
3. Los destinatarios «inciertos» se revisan en la conversación de Kommo y no se reenvían.
4. V3 y devoluciones tienen sus propios controles y no se ven afectados.

## 4. Riesgos y seguimiento

- **Primera campaña real:** la lanzará un administrador autorizado y debe supervisarse; se recomienda una audiencia pequeña. La pantalla real con sesión de administrador no fue verificada por el equipo técnico (solo con pruebas automáticas).
- Hoy hay 0 consentimientos: ninguna campaña tendrá destinatarios hasta registrarlos con evidencia.
- Auditoría de los 97 lanzamientos históricos: aplazada por decisión del responsable.
- Kommo no informa entrega ni lectura; «aceptada» no equivale a entregada.
- Una sola plantilla de texto fijo; anunciar un descuento requiere otra plantilla aprobada por Meta.
- La campaña QA V5 KEVIN sigue «aprobada» sin destinatarios pendientes; puede archivarse desde la interfaz.

## Dictamen

**GO — Comercial V5 en operación permanente.** Implementación técnica de Comercial V1–V5 cerrada; siguiente etapa: documentación, capacitación y entrega.
