# Comercial V3 — activación permanente en producción

Autorización: Kevin Ramos, 14/12/2026. Por decisión del responsable se omitió el QA adicional fuera de la ventana de 24 horas; el Salesbot 209417 fue reemplazado en Kommo por el responsable con la plantilla aprobada 145931, canal 31554 y destinatario `main_contact`.

## Activación efectiva

- Corte operativo exacto: **15/12/2026 00:01:09.409845 UTC** (14/12/2026 19:01:09 America/Lima).
- Controles habilitados: **15/12/2026 00:01:23 UTC**.
- Versión desplegada: commit `bb6780b6c61e`, release `rc-2e-bb6780b6c61e-20261214T235951Z`.
- Verificación posterior: cumpleaños `activo:true`, `modo:operativo`, `sin_devolucion_elegible`; devoluciones `enabled:true`, `processed:0`.

## Configuración productiva

- `kommo_cumpleanos_automatica`: habilitado, operativo, `inicio_at` igual al corte, plantilla 145931, canal 31554, vigencia 48 h, `registro_automatico:false`.
- `kommo_cumpleanos_scheduler`: habilitado, `51 * * * *`.
- `kommo_devolucion_automatica`: habilitado, mismo corte, embudo 12309759, origen 95238179, destino 95238183, agradecimiento 3914317.
- `kommo_devolucion_scheduler`: habilitado, `2-59/15 * * * *`, lease de 600 s.
- Salesbot 209417 se lanza solo después de la última barrera atómica.

## Tareas programadas

| ID | Nombre | Frecuencia | Función |
|---:|---|---|---|
| 1 | `kommo-retry-queue` | cada 15 min (`*/15`) | sin cambios |
| 5 | `kommo-cumpleanos-auto-hourly` | horaria, minuto 51 | `kommo-cumpleanos-auto` |
| 6 | `kommo-process-devoluciones-quarter-hourly` | cada 15 min, minutos 2/17/32/47 | `kommo-process-devoluciones` |

Las tres están activas y sin duplicados. Devoluciones usa como máximo 96 ejecuciones diarias; cumpleaños, 24.

## Exclusiones y controles

- 29 devoluciones siguen en `revision_manual` con `EXCLUSION_PERMANENTE` y 0 intentos.
- Ninguna devolución histórica `etapa_confirmada` queda sin solicitud; ninguna devolución es posterior al corte al activar.
- 5 solicitudes históricas, 0 abiertas. 0 consentimientos y 1 BAJA.
- Solo se pide cumpleaños con consentimiento WhatsApp/promociones acreditado para el número exacto actual. BAJA, OMITIR sin consentimiento posterior, cumpleaños existente, solicitudes previas, Lead reutilizado o cambios de teléfono/contacto bloquean.
- Un resultado incierto nunca se relanza. Toda fecha recibida espera confirmación administrativa en **Clientes y promociones → Cumpleaños pendientes**.
- V5 general sigue sin ejecución.

Con 0 consentimientos actuales, no debe producirse ningún envío de cumpleaños hasta que exista un cliente elegible y autorizado.

## Validación pendiente: primer envío operativo

1. Al registrar el primer consentimiento real, confirmar que el número coincide exactamente con la ficha y con el contacto principal del Lead.
2. Tras su primera devolución nueva, comprobar una única solicitud en `bot_iniciado`, UUID en Lead 3914877/3914881 y mensaje saliente de plantilla en Kommo.
3. Confirmar recepción, capturar la respuesta como candidata y confirmarla desde Cumpleaños pendientes.
4. Ante duplicado, destinatario incorrecto, error remoto o resultado incierto, apagar de inmediato y no relanzar.

## Desactivación de emergencia

1. Fijar `habilitado:false` en `kommo_cumpleanos_automatica` y `kommo_devolucion_automatica`; esto bloquea llamadas programadas y manuales.
2. Fijar `habilitado:false` en ambos schedulers.
3. Pausar las tareas 5 y 6 sin tocar la tarea 1.
4. No reiniciar intentos ni rearmar resultados inciertos. Un POST ya aceptado por Kommo no puede cancelarse desde Lovable.

## Dictamen

**GO: V3 y devoluciones automáticas operan en producción desde el corte indicado.** La validación del primer envío operativo con plantilla permanece pendiente hasta que exista un cliente con consentimiento acreditado.
