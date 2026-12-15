# Comercial V5 — Ejecución general de campañas (15/12/2026)

Estado: **implementado, desplegado y publicado con el envío general APAGADO.** No se envió ningún mensaje, no se creó ningún consentimiento ni campaña, y no se tocaron V3, devoluciones ni sus programaciones.

## 1. Resumen de implementación

- **Ejecución manual por lotes en servidor.** El administrador pulsa «Ejecutar campaña»; la función `kommo-campana-ejecutar` cambia la campaña a «En ejecución» y arranca un proceso que trabaja ~45 s por lote y se encadena a sí mismo hasta terminar. No depende del navegador. Sin programación por fecha y **sin tarea periódica** (no fue necesaria).
- **Un único proceso por campaña** (arrendamiento con vencimiento en `campana_ejecuciones`). Doble clic, dos pestañas o una cadena duplicada no producen envíos dobles.
- **Controles por destinatario, en este orden:** reserva (consentimiento del número exacto, BAJA, revocación, clasificación, duplicados, límite de frecuencia) → lectura del contacto en Kommo (todos sus teléfonos deben ser el número consentido) → confirmación inmediatamente anterior (interruptor, estado, aprobación, vigencia, promoción, de nuevo consentimiento/BAJA y frecuencia con bloqueo) → Salesbot 209475 → registro del resultado.
- **Un intento por destinatario.** Aceptado o incierto nunca se repite. Solo un rechazo por límite de Kommo (HTTP 429, acreditado como no recibido) vuelve a pendiente.
- **Pausa y cancelación efectivas** para todo lo no enviado; cancelar libera también lo reservado sin solicitud.
- **Recuperación.** Si un proceso se interrumpe: lo reservado sin solicitud vuelve a pendiente; lo posiblemente solicitado queda **incierto**.
- **Pausa automática** ante: interruptor apagado, vigencia vencida, aprobación o promoción cambiada, Salesbot inactivo, plantilla no aprobada o con otro texto, credencial rechazada (401/402/403), límite repetido o 3 fallos seguidos.
- **Cierre automático** a «Finalizada» cuando no queda nada pendiente; el historial lo atribuye al administrador que lanzó.
- **Límite de frecuencia** entre campañas: 30 días por defecto, configurable 1–365 desde la pantalla; no puede desactivarse. Cuenta solicitudes aceptadas, acreditadas, inciertas o en curso de **otra** campaña al mismo cliente, contacto o número.
- **Interfaz.** Ejecutar / Pausar / Reanudar / Cancelar / Continuar procesamiento solo para administradores; confirmación con número de destinatarios, plantilla y **texto real**; avance, motivo de pausa y exclusiones por motivo. Textos desactualizados de V4 y V5 corregidos. El «mensaje propuesto» pasa a «nota interna · no se envía».
- **BAJA:** sigue siendo registro manual en la ficha del cliente.
- Base de datos: migración `0038_comercial_v5_09_ejecucion_general.sql` (idéntica a `docs/comercial-v5/sql/09_ejecucion_general.sql`).

## 2. Evidencia de pruebas (sin mensajes reales)

| Conjunto | Resultado |
|---|---|
| Base de datos aislada con las migraciones reales + proceso real con Kommo simulado (`scripts/v5-ejecucion-pg-test/run.sh`) | 101 comprobaciones |
| Concurrencia (mismo conjunto): dos procesos → un solo arrendamiento; reservas disjuntas; dos campañas simultáneas sobre la misma persona → un solo envío; dos ejecuciones a la vez → ningún destinatario repetido | incluidas |
| Servidor (Deno), incluidas V3 y devoluciones | 91 |
| Aplicación (Vitest), regresión general | 1.144 |
| Conjuntos aislados anteriores de V5 (QA 503 y ejecución) | en verde |
| Producción: función desplegada; sin sesión responde 401; ficha interna inválida 401 | verificado |

No se abrió la pantalla real como administrador (las cuentas son por DNI y no se creó un usuario de prueba en producción); la pantalla se verificó con pruebas de componente.

## 3. Estado productivo tras el despliegue

- `campanas_envio_habilitado`: **ausente (apagado)**. Límite de frecuencia: 30 días (por defecto).
- Campañas: 2 (QA V5 KEVIN aprobada, sin pendientes generales; otra archivada). Consentimientos: 0. BAJA: 1. Ejecuciones: 0.
- V3 y devoluciones: controles y tareas 1, 5 y 6 sin cambios; 29 exclusiones intactas.

## 4. Activación definitiva (requiere autorización expresa)

Una sola operación: crear la clave privada `campanas_envio_habilitado = true`. No requiere despliegue ni publicación. Antes: confirmar Salesbot 209475 activo y plantilla 145739 aprobada (la pantalla lo verifica en cada confirmación).

## 5. Desactivación de emergencia

1. En la pantalla: **Pausar** (detiene lo no enviado en segundos) o **Cancelar**.
2. Global: eliminar o poner en `false` `campanas_envio_habilitado`. Toda campaña en ejecución pasa sola a «Pausada» y nada se reserva ni confirma.
3. En Kommo: desactivar el Salesbot 209475 (el proceso pausa al comprobarlo).
Lo ya aceptado por Kommo no puede retirarse.

## 6. Consumo estimado

- En reposo: **cero** (sin tarea periódica).
- Por destinatario: ~4 operaciones de base de datos y 2 llamadas a Kommo (lectura del contacto + Salesbot), ~1 s.
- Por campaña: una ejecución de función por cada ~45 s; 100 destinatarios ≈ 2–3 min y 3–4 ejecuciones; 1.000 ≈ 20–25 min y ~30 ejecuciones. Límite técnico de audiencia: 5.000.
- La pantalla consulta el avance cada 5 s solo mientras se mira una campaña en ejecución.

## 7. Procedimiento del administrador

1. **Consentimiento:** Clientes y promociones → Clasificación de cartera → ficha del cliente → Consentimiento promocional (con evidencia, para su número actual). Sin esto nadie recibe campañas.
2. **Crear:** pestaña Campañas → Nueva campaña → nombre, objetivo, fechas de vigencia, segmentos y meses de cumpleaños → Guardar borrador.
3. **Gestionar → Pasar a revisión → Preparar audiencia.** Revise habilitados y excluidos con su motivo.
4. **Aprobar campaña.** Cualquier edición posterior invalida la aprobación.
5. **Ejecutar campaña:** revise destinatarios y texto, marque la confirmación. Puede cerrar la pestaña.
6. **Seguimiento:** pendientes, aceptadas por Kommo (no es entrega), inciertas, errores y excluidos por motivo. **Pausar / Reanudar / Cancelar** cuando haga falta. Si aparece «Continuar procesamiento», púlselo.
7. **BAJA:** cuando un cliente responda BAJA, regístrela en su ficha; revoca todo el número.
8. **Inciertos:** revise la conversación en Kommo; no se reenvían.

## 8. Riesgos pendientes

- Auditoría de los 97 lanzamientos históricos: aplazada por decisión del responsable.
- Kommo no informa entrega ni lectura. Los disparadores del Salesbot no son verificables por API.
- Entre la última comprobación y el envío puede llegar una BAJA (fracción de segundo).
- Una sola plantilla de texto fijo: anunciar un descuento requiere otra plantilla aprobada por Meta.
- Si la cadena de lotes se corta (caso raro), la campaña espera a que un administrador pulse «Continuar procesamiento»; la alternativa sería una tarea periódica, no incorporada.
- Primer envío general real aún no realizado: conviene supervisarlo con una audiencia pequeña.

## Dictamen

**GO técnico para activar V5** cuando el responsable lo autorice. Hasta entonces el envío general permanece apagado.
