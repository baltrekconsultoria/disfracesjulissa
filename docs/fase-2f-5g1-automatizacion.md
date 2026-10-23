# 2F-5G.1 — Automatización preparada en código, producción OFF

## A–B. Arquitectura y archivos

Se conserva webhook → `kommo_eventos_inbound` → `kommo-process-inbound` → RPC existente de alta → `kommo_prereservas`. La conversión en `/prereservas` sigue siendo explícita del operador. No se crean contratos, PDFs, Leads ni WhatsApp; integración presencial y cron saliente no modificados.

- Nuevo `_shared/automatico-inbound.ts`: política pura, autenticación interna y exclusión persistente.
- `kommo-process-inbound/index.ts`: entrada independiente `?automatico=1`, reutilización del procesamiento, corte, relecturas, claims CAS, error cerrado y exclusión del rescate global.
- Nuevo `kommo-process-inbound/automatic-diagnostic.ts`: diagnóstico `GET ?automatico=1&diagnostic=1`, exclusivamente administrador y solo lectura.
- `kommo-process-inbound/diagnostic.ts`: consumo persistido del piloto independiente de habilitación.
- Pruebas: `automaticoInbound2F5G.test.ts`, `inboundDiagnostic2F6A.test.ts`, actualización de compatibilidad en `pilotoInbound2F5E.test.ts`.
- Reglas técnicas en ambos `AGENTS.md`; seguimiento en `roadmap.md`.

## C–D. Configuración e histórico

Clave privada **independiente** `kommo_automatico_inbound` en `app_internal_config`. No se escribió ningún registro productivo. Ausencia = OFF. Plantilla para autorización posterior (no ejecutada):

```json
{
  "habilitado": false,
  "inicio_at": null,
  "pipeline_id": 12309759,
  "status_id": 110350100,
  "limite": 1,
  "autorizacion_id": null,
  "leads_qa": null
}
```

ON exige fecha ISO con zona, ya alcanzada, UUID de autorización, embudo/etapa exactos y lote de 1–20. Para QA exige lista explícita de Leads nuevos. El corte es **recepción `created_at > inicio_at`**, no hora del despliegue ni fecha remota. Ignorados, procesados, agotados, no reintentables y otros embudos/etapas quedan fuera. Se relee estado real remoto y se conserva prereserva convertida; documento sigue siendo texto con ceros.

## E–F. Autenticación, concurrencia e idempotencia

La entrada programada solo admite POST con `x-cron-token`, comparado con el token interno existente, sin exponerlo. La entrada manual mantiene sesión y permiso. El diagnóstico exige administrador antes de leer configuración.

Singleton `kommo_automatico_inbound_worker` con UUID de propietario y liberación compare-and-delete; no expira ni se roba. Un crash exige reconciliación explícita, evitando una sustitución que compita con el worker tardío. El manual se bloquea mientras control continuo/worker estén activos. Claims por evento comparan contador, estado y máximo; resultados quedan condicionados al timestamp del claim. Reintentos conservan backoff existente 1/5/15/60/180 minutos, máximo 5. No hay rescate automático global. Alta usa la RPC existente y relectura de candidatos; fallos de lectura nunca equivalen a ausencia. Identidades conflictivas y datos comerciales incompletos quedan en revisión.

Pruebas ejecutan **el handler HTTP real** compilado en memoria con Data API/Kommo aislados, no solo una política duplicada. Cubren nuevo/existente, varios Leads, duplicados, corte, etapa cancelada, CE, extranjero, revisión, errores, fallo parcial, workers, intento máximo, OFF y cambio durante lectura. No se invocó procesador productivo.

Resultado final: **747/747 pruebas, 51 archivos aprobados**; compilación y typecheck automáticos `build OK` (2026-10-23T19:33:48Z). No se ejecutaron build/typecheck manuales por restricción del entorno. Las advertencias previas de pruebas React (`act`/descripción de diálogo) no impidieron la suite.

## G–H. Release y producción

**No se solicitó despliegue ni publicación.** Último release productivo certificado previo: `rc-2e-8040656c3fee-20261023T185516Z`; no se presenta como release de esta implementación. El diagnóstico nuevo y la corrección visual del consumo están preparados en código, no certificados desplegados.

Lecturas productivas: piloto `habilitado=false`, `alta_automatica=false`, consumo conservado `2026-10-23T19:22:34.761Z`; control continuo ausente. Solo job 1 saliente `kommo-retry-queue`, activo cada 15 minutos. Cinco eventos procesados permanecen cinco; ignorados aumentaron de 1504 a 1505 por recepción externa durante esta fase (no atribuida a nuestras acciones). No hubo escrituras productivas, cambios de secretos ni ejecución de colas.

## I–J. Activación gradual y kill-switch (procedimiento, no ejecución)

1. Resolver los riesgos siguientes y autorizar expresamente despliegue, sin publicar frontend.
2. Certificar GET administrativo del release nuevo: OFF, piloto consumido, cron saliente intacto; certificar rechazo público.
3. Autorizar un inicio UTC explícito **anterior a la recepción de nuevos eventos QA**, UUID nuevo, lote 1 y allowlist de Leads QA nuevos. No reutilizar el piloto.
4. Configurar control privado con CAS por canal administrativo, entonces autorizar una tarea inbound independiente con autenticación interna. No tocar job saliente.
5. Verificar una creación y lectura de prerreserva en `/prereservas`, ausencia de contratos/WhatsApp, luego otro Lead del mismo Contact. Detener ante identidad ambigua, duplicados o errores.
6. Kill-switch: poner `habilitado=false` preservando corte y autorización mediante CAS; pausar solo tarea inbound. GET debe informar OFF. Relectura antes de claim, alta y escritura interrumpe el lote. Una transacción ya iniciada no se revierte retroactivamente.
7. Consultar última ejecución, elegibles, procesados, errores/reintentos, excluidos y worker ocupado. Revisión/posibles duplicados del diagnóstico se identifican explícitamente como **última ejecución**, no acumulado global.

## K. Riesgos pendientes — NO-GO para piloto automático productivo

- No hay certificación desplegada ni recorrido real QA autorizado; pruebas aisladas no certifican operación productiva.
- Falta endurecer en una frontera transaccional única la lectura de control, ocupación de Lead, creación/vinculación del cliente, escritura de prerreserva y cierre del evento. OFF o conversión concurrente entre lectura y RPC puede dejar un efecto parcial; se conserva idempotencia y se exige revisión, pero no se promete atomicidad total.
- La RPC de alta serializa Contact/documento, no teléfono entre escritores externos al singleton; falta probar/fortalecer ese caso sin modificar históricos ni integración presencial.
- Worker colgado queda retenido; procedimiento de reconciliación debe comprobar que no existe worker vivo y revisar efectos antes de liberar. No hay takeover ni rescate automático.
- Estado manual y automático deben compartir exclusión transaccional para cerrar la carrera de un manual iniciado justo antes de ON. El bloqueo administrativo actual no prueba esa carrera atómica.
- Antes de ON deben verificarse definición/permisos reales de RPC e índices y normalización histórica completa. No se alteraron RLS ni migraciones de otras tablas.
- El mecanismo nativo está preparado mediante entrada interna y procedimiento; **no se creó ningún cron inbound**, ni siquiera inactivo.

**2F-5G.1 BLOQUEADA — NO ACTIVAR AUTOMATIZACIÓN**

La implementación y pruebas están preparadas, pero los riesgos anteriores impiden certificarla como lista para activación productiva.