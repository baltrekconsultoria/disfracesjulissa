# QA aislado — Inbound Kommo B1–B5 + reintentos manuales

**Fecha:** 2026-10-28  
**Alcance:** PR #1 (commit `e4cc5c6`) y PR #2 (base `5c3a9e5`).  
**Estado:** NO-GO para merge, deploy, habilitar cron o inbound continuo.  
**Responsables de certificación:** técnico de backend/DB + funcional.  

## 1. Reglas de aislamiento (obligatorias)

1. Crear un proyecto de Supabase **nuevo e independiente**, marcado QA, o una instancia PostgreSQL local. No utilizar el proyecto productivo de Disfraces Julissa ni conectarse a él desde tests.
2. Usar exclusivamente datos **sintéticos** (Contacts, Leads, clientes y contratos ficticios). No copiar tablas con datos personales reales.
3. No usar tokens, URLs o credenciales productivas de Supabase o Kommo. Sustituir servicios Kommo por mocks o un entorno sandbox autorizado; bloquear egreso a Kommo real.
4. Verificar configuración inbound OFF y ausencia de cron real antes de cargar fixtures. Cualquier activación automática será **solo en QA** con una lista explícita de Leads ficticios.
5. Identificar versión de esquema y migraciones aplicadas en QA; no ejecutar `sql-pendiente` ni migrations antiguas sin auditoría. Preparar snapshot/restauración de la base QA.
6. La rama `main` de GitHub, Lovable y las Edge Functions productivas quedan fuera de alcance.

## 2. Evidencia ya disponible

- PR #1: Codex reportó **784/784** Vitest y build exitoso el 2026-10-27, con simuladores; no equivale a PostgreSQL real.
- PR #2: reproducción del defecto manual y corrección de `partialReview`; pendiente repetir la suite completa sobre el commit actual.
- 2026-10-28: **4/4** escenarios de ejecución aislada del procesador:
  - `MANUAL_PARTIAL_CAS_AND_INSERT_FAILURE`: Contact vinculado, inserción de prerreserva falla -> evento error, intento 1, `reintentable=false`, sin próxima ejecución y segundo intento no lo reclama.
  - `MANUAL_REMOTE_READ_FAILURE_RETRYABLE`: fallo de lectura previo a escrituras -> evento error, `reintentable=true` y backoff.
  - `MANUAL_CONCURRENT_LOCK_ONE_WINNER`: dos invocaciones manuales -> HTTP 200 y 409, un único procesamiento.
  - `MANUAL_CHECKPOINT_FAILURE_RETAINS_LOCK`: fallo del checkpoint -> HTTP 409, evento `procesando`, singleton retenido; segunda invocación bloqueada.
- Estas cuatro verificaciones usan un simulador Data API en memoria, no PostgreSQL ni Kommo.

## 3. Matriz obligatoria de PostgreSQL QA real

| ID | Escenario | Invariante y evidencia esperada |
|----|-----------|--------------------------------|
| Q1 | Dos workers automáticos sobre mismo evento | Un único claim, 1 cliente y 1 prerreserva; segundo bloqueado |
| Q2 | Dos solicitudes manuales simultáneas | Singleton compartido, solo una procesa; contador no se duplica |
| Q3 | Manual y automático concurrentes | Exclusión mutua incluso si cambia control OFF/ON entre lecturas |
| Q4 | CAS de `clientes.kommo_contact_id` compite contra otro escritor | Si cambia a Contact distinto -> bloqueo; si es el mismo -> idempotencia |
| Q5 | `kommo_alta_cliente_inbound` realiza commit y se pierde respuesta | Evento no se reintenta automáticamente; ninguna segunda alta sin reconciliar |
| Q6 | Inserción/actualización de `kommo_prereservas` puede haber hecho commit y falla respuesta | Sin recreación ni sobrescritura de cliente, Lead o prerreserva |
| Q7 | Guardar `ignorado`, `procesado` o `error` falla/no coincide CAS | Nunca reportar éxito terminal falso; lock retenido si checkpoint incierto |
| Q8 | Worker antiguo responde tarde después de cambio de control | Sin escrituras adicionales tras perder titularidad; revisar fencing real |
| Q9 | Prerreserva convertida o Lead perteneciente a otro contrato | No alterar contrato ni reasignar Lead |
| Q10 | Evento anterior al corte, fuera de pipeline/etapa, o sin allowlist QA | No crear clientes, no reclamar eventos ajenos |
| Q11 | Falla de solo lectura sin mutación posible | Reintento/backoff permitido sin crear duplicados |
| Q12 | Conciliación tras lock retenido | Inspección, evidencia, aprobación y recuperación supervisada sin ejecutar workers tardíos |

**Por cada caso:** registrar hora UTC, commit, identificador de entorno QA, IDs ficticios, estado/cantidad de filas antes y después, respuesta HTTP, logs sanitizados y resultado GO/NO-GO. Idealmente repetir simultaneidad en varias iteraciones.

## 4. Conciliación segura de singleton retenido (diseño del runbook)

- La clave de control es `app_internal_config.key = 'kommo_automatico_inbound_worker'`; es de uso interno, no debe exponerse al frontend.
- Si persiste, **no eliminar automáticamente la fila**, ni bajar el umbral de recuperación ni volver a habilitar cron para desbloquear.
- Pausar la ejecución en QA; comprobar que no hay requests/workers tardíos activos (incluyendo solicitudes HTTP y RPC todavía en vuelo).
- Reconciliar el evento afectado: `kommo_eventos_inbound` (estado/intentos/último intento), `clientes`, `kommo_prereservas` y, solo si corresponde, asociaciones de Lead en mock Kommo.
- Distinguir resultados confirmados, efectos parciales y escrituras inciertas. Documentar propietario de incidente y comprobación independiente.
- Diseñar una operación administrativa **explícita y auditada** para liberar solo la clave/owner previamente verificada, usando condición CAS y revisión de estado; **no ejecutar una instrucción SQL ad hoc en producción**.
- Repetir en QA la prueba de recuperación y verificar que ninguna ejecución anterior puede escribir después.

## 5. Puertas de salida

- **G0:** entorno aislado, datos sintéticos, credenciales no productivas y snapshot QA confirmados.
- **G1:** suite completa Vitest y build en el commit final, logs adjuntos al PR.
- **G2:** Q1–Q12 con PostgreSQL QA, resultados verificables y cero duplicados.
- **G3:** runbook de conciliación y procedimiento de rollback probados, sin reactivación accidental.
- **G4:** aprobación técnica y funcional explícita; recién entonces considerar merge separado de despliegue.

**Prohibido hasta G4:** merge a `main`, `Publish` en Lovable, desplegar funciones, cambiar configuración productiva o habilitar procesamiento inbound continuo.
