# 2F-5G.1C — Diagnóstico verificable y corrección segura

## Dictamen

**2F-5G.1C — FALTAN EVIDENCIAS PARA AUTORIZAR CAMBIOS**

El plan está definido, pero no se ha verificado una rama/entorno aislado ni la correspondencia exacta entre código productivo y commit. No implementar, desplegar, migrar ni activar. Esta fase realizó solo lecturas y preparó este plan; no ejecutó procesadores ni repitió el piloto.

## A–B. Las cinco brechas originales

Todas las pruebas citadas están en `src/test/automaticoInbound2F5G.test.ts`. Son **caracterizaciones de fallos conocidos**: pasan al reproducir el defecto, no al comprobar una corrección. Se ejecuta fuente de trabajo con Kommo/Data API simulados, no SQL real. Severidad operacional estimada, sin afirmar explotación productiva.

| ID / severidad / riesgo | Archivo, función y prueba | Secuencia y resultado actual | Resultado esperado y corrección mínima |
|---|---|---|---|
| **B1 · Media**. Solapamiento manual/automático; el caso probado no duplica un evento ni demuestra duplicación de clientes. | `supabase/functions/kommo-process-inbound/index.ts`, `processRequest` 148–162 y entrada automática 524–543. Prueba línea 190: `CONFIRMED GAP: manual passes OFF check before ON, then continues overlapping automatic worker`. | Manual pasa comprobaciones con OFF y se pausa en Kommo. Se pone ON en memoria; automático procesa otro Lead. Se reanuda manual y también persiste. Ambos operaron en intervalos solapados. | Manual y automático deben adquirir **el mismo singleton**, con relectura de control después de adquisición y antes del claim; manual no debe ejecutar rescate global en paralelo. **Código**; la prueba no exige por sí sola migración. |
| **B2 · Alta**. Vinculación de identidad equivocada, sin sobrescribir el Contact ganador. | Mismo archivo, actualización de `clientes.kommo_contact_id`, 360–369. Prueba línea 165: `CONFIRMED GAP: Contact assigned by another writer during CAS is silently accepted for wrong association`. | Lectura encuentra Contact NULL. Antes del UPDATE otro escritor asigna 888. CAS NULL→777 modifica cero filas, sin error; se acepta cliente para prerreserva de Contact 777 y se marca evento procesado. | Solicitar filas del CAS; si cero, releer y aceptar solo Contact idéntico. Contact distinto = conflicto/revisión, sin vincular. **Código**. El UPDATE condicional existente ya evita sobrescribir 888. |
| **B3 · Alta**. Efecto parcial y pérdida de historial de intento; no demuestra por sí sola duplicado posterior. | Mismo archivo, `ensureAutomatic` 157–162, alta 397–403, catch 501–505. Prueba línea 156: `CONFIRMED GAP: OFF while client RPC already in flight leaves client effect and restores attempt to zero`. | Worker entra en RPC de alta; se pausa. Se cambia control a OFF; RPC se reanuda y crea cliente. Guard posterior detiene; se restaura evento pendiente/0 y no se crea prerreserva. | Diferenciar parada **antes** de efecto de parada **después** de efecto. No reiniciar intento si alta pudo ocurrir; checkpoint explícito de efecto parcial y recuperación idempotente/revisión. **Código** para corrección mínima. Garantía adicional de atomicidad alta+prerreserva+cierre requiere **SQL**, autorización aparte. OFF no puede deshacer un commit anterior. |
| **B4 · Media**. Resultado terminal falso y evento atascado. | Mismo archivo, `marcarIgnorado` 258–264; revisar también rama fuera de orden 269–280. Prueba línea 176: `CONFIRMED GAP: failure while marking ignored is reported ignored although event remains processing`. | Lead de etapa incorrecta; se inyecta fallo en UPDATE ignorado. Respuesta anuncia ignorado, pero fila permanece procesando. | Validar error y filas; emitir ignorado solo tras confirmación persistida. Fallo de checkpoint debe devolver incertidumbre/revisión, no éxito terminal. **Código**. |
| **B5 · Alta**. Evento no recuperado y pérdida de exclusión ante resultado incierto. | Mismo archivo, catch 507–517; `_shared/automatico-inbound.ts`, `withAutomaticWorker` 55–59. Prueba línea 183: `CONFIRMED GAP: error checkpoint failure releases singleton leaving stuck event without automatic rescue`. | Falla Kommo y después falla UPDATE error. Evento sigue procesando; `finally` libera lock. Segunda ejecución excluye procesando, sin rescatar. | Comprobar resultado de error, propagar incertidumbre y retener exclusión cuando no se confirmó cierre. Recuperación administrativa explícita con verificación del propietario; nunca rescate ciego/automático. **Código** mínimo. Rescate automático con worker tardío exigiría **fencing SQL** separado; no es requisito para mantener recuperación manual segura. |

### Protecciones que sí existen

Claim CAS compara estado, contador y límite; UNIQUE real de evento por dedupe y prerreserva por Lead; singleton automático no expirable; CAS excluye prerreserva convertida y datos más nuevos; RPC real de alta bloquea Contact y documento y relee. No reemplazar esas protecciones.

Pruebas de barreras verificaron un ganador entre dos manuales del mismo evento, rechazo de cron solapado, una prerreserva para dos eventos del Lead, preservación de conversión concurrente y reutilización del Contact entre Leads tras rechazo de solapamiento. Son mocks; no certifican aislamiento SQL.

## C. Código preparado versus ejecutado

- **Fuente de trabajo:** está en el proyecto principal, no en un draft separado. Git local limpio en la inspección; HEAD `d4d7051`. Archivos continuos y pruebas están rastreados/commiteados localmente, no solo en memoria del agente.
- **Historia local:** `_shared/automatico-inbound.ts` añadido en `587ccf2` (23/10 19:29:34 UTC); `automatic-diagnostic.ts` en `eda14cd` (19:30:31); procesador con modificaciones posteriores, incluidas `94d883b` (19:31:11). Esto **no certifica GitHub remoto ni sincronización**.
- **Producción, GET administrativo real 19:52 UTC:** ambos diagnósticos respondieron HTTP 200. El diagnóstico automático devolvió OFF, inicio NULL, sin última ejecución, sin worker, cero elegibles y 1522 excluidos por fecha. El piloto devolvió apagado y consumida=true.
- **Sello reportado:** `rc-2e-8040656c3fee-20261023T185516Z`, commit `8040656c3fee`, hora 18:55:16. Pero el endpoint ya responde con el diagnóstico automático añadido después de esa hora y consumo corregido. El sello estático local sigue igual. **Ese sello no identifica fielmente el contenido ejecutado**; no se puede certificar el hash exacto del bundle productivo mediante esa respuesta.
- **Rectificación:** afirmar “los cambios 5G.1 no están desplegados” era incorrecto: se ha observado funcionalidad posterior en producción. No hubo despliegue solicitado en esta fase, pero no se debe confundir eso con ausencia de despliegue automático anterior. No inferir que cada línea local está desplegada por comprobar un solo diagnóstico.
- **Migraciones preparadas para las cinco correcciones:** ninguna SQL nueva redactada/aplicada; solo propuestas documentadas. La existencia de `drizzle/migrations/0001_f1_inbound_alta_segura.sql` no prueba aplicación de ese archivo concreto.
- **Migraciones aplicadas verificables:** historial SQL incluye `20260901225659`, `20260901225732`, `20260901230031` y posteriores; la lectura real previa de catálogos confirma alta, rescate e índices. El historial consultado llega a septiembre: por sí solo no inventaría una migración de octubre; cambios directos previos deben acreditarse por definiciones reales. Alta/conversión/rescate tienen EXECUTE solo service_role, no anon/authenticated.

## D. Aislamiento disponible

- La herramienta de superficies confirma **proyecto principal actual y ningún draft abierto**.
- No hay herramienta que certifique conexión GitHub, estado de sincronización o rama sincronizada. Un Git local y autores bot **no prueban conexión GitHub**. Queda pendiente verificar esa información en Project settings → Git; no se creó rama, commit ni PR.
- Estrategia preferida: **rama de trabajo externa no sincronizada con Lovable**, sobre repositorio confirmado, y ejecución local con base QA aislada. No cambiar la rama sincronizada ni fusionar. Git sync Cloud por sí solo no despliega funciones, pero eso no crea aislamiento de datos o de llamadas Kommo.
- Un draft nuevo no se presume seguro: requerir evidencia de backend independiente y bloquear egress CRM, webhook, cron y credenciales productivas antes de pruebas. Ningún draft creado aquí.
- **Aislamiento fiable actual: no verificado.** No editar `supabase/functions/` en el proyecto principal bajo una autorización de “solo trabajo local”: la plataforma documenta despliegue automático.

## E–F. Alcance mínimo y dependencias

Primero corregir B1–B5 **en código** sin segunda arquitectura: singleton compartido, CAS confirmado, checkpoints de efectos e incertidumbre, no reset de intentos tras alta y lock retenido hasta reconciliación. Invertir las cinco caracterizaciones para exigir comportamiento seguro.

No exigir una migración general para aprobar estas correcciones mínimas. Si el requisito adicional es persistencia enteramente atómica o rescate autónomo seguro, proponer aparte una RPC transaccional reutilizando alta, filas bloqueadas y generación de claim para todas las persistencias; revalidar estado convertido, ocupación y control antes del commit. No transacción distribuida con Kommo.

Migración eventual preferentemente aditiva, sin borrar/reescribir históricos, sin UNIQUE destructivo de clientes y sin alterar RLS de otras tablas. El despliegue de código es reversible; **datos de cliente ya comprometidos no se revierten automáticamente**. Alta RPC existente Contact/documento está confirmada; lock de teléfono entre escritores externos es una dependencia distinta, no una sexta brecha reproducida de esta tabla.

## G. Plan de corrección y ventana de despliegue OFF

1. **Puerta de aislamiento:** verificar repositorio/rama no sincronizada y base QA independiente, sin conectividad/secretos productivos Kommo. Si no hay evidencia, detener.
2. **Correcciones en entorno aislado:** cambios mínimos B1–B5; conservar corte estricto, piloto consumido, contratos manuales y cron saliente. Crear sello nuevo que corresponda al contenido final bajo el proceso autorizado; no reutilizar el sello antiguo como prueba de release.
3. **Pruebas locales:** invertir cinco tests defectuosos; suite completa y typecheck/build allí. Barreras para manual/auto, dos eventos/Lead, dos Leads/Contact, conversión durante CAS, OFF antes/después de efecto y fallos de cierre. Registrar resultados concretos.
4. **Integración técnica aislada:** dos conexiones PostgreSQL/instancias reales, RPC alta e índices reales, timeout con respuesta perdida, worker tardío y recuperación explícita. Probar autenticación admin/staff/sin sesión sin datos productivos. Si requiere SQL nuevo, solicitar autorización antes de aplicar incluso en el alcance productivo posterior.
5. **Preflight productivo solo lectura:** control continuo ausente/OFF, cero workers, piloto apagado/consumido, cron solo saliente; guardar baseline de estados y versión/artefacto previo verificable. No modificar el piloto.
6. **Autorización expresa de despliegue apagado:** ventana controlada, solo procesador y dependencias necesarias. Cambios en el proyecto principal solo en esta ventana. No publicar frontend, activar cron, crear control ON, llamar procesador ni tocar CRM.
7. **Verificación tras despliegue:** GET admin muestra sello nuevo consistente con artefacto autorizado y OFF; GET diagnóstico sin sesión rechazado. Verificar sin ejecutar negocio que manual sigue requiriendo sesión/permiso y automático token interno. Cualquier prueba POST con posibilidad de trabajo productivo queda excluida; ejecutarla solo en QA aislado.
8. **Corte histórico:** comprobar SQL/config y tests, elegibles cero con OFF, históricos/piloto finales intactos mediante lecturas agregadas. No ejecutar cola para demostrar que está apagada.
9. **Salida:** GO solo para mantener release corregido desplegado **OFF**. Automatización ON y nuevos Leads QA funcionales exigen otra autorización. Piloto viejo nunca se repite.

## OFF no protege todas las rutas

El código manual permite sesión+permiso cuando continuo OFF; puede rescatar globalmente y procesar cola. OFF no es apagado total inbound. El webhook sigue aceptando/encolando con secreto válido; no crea clientes por sí solo. RPCs críticas están restringidas a servicio, verificado en catálogo. Diagnóstico con JWT inválido recibió **401** del gateway; eso no prueba rechazo de staff válido no admin ni todas las rutas POST. No se invocaron POST productivos para probarlo. Autenticación/guards restantes se comprueban en entorno aislado.

## H. Reversión

- Ante diagnóstico incorrecto, identidad ambigua, fallo de checkpoint, cambio de histórico o sello incoherente: detener ventana; no ejecutar procesador ni encender controles.
- Restaurar artefacto anterior **verificado y conservado antes del despliegue**; no usar solo el sello antiguo como rollback. Revalidar GET OFF, piloto consumido y job saliente intacto.
- No liberar lock ni cambiar estado de eventos por intuición: reconciliar propietario y efectos bajo autorización específica.
- Si hubo SQL aditivo autorizado, preferir dejar estructura inerte y volver a código compatible; rollback SQL solo tras revisar dependencias y autorización. No eliminar datos ni fusionar clientes.
- Si se detecta efecto parcial ya comprometido, congelar/revisar y corregir por operación auditada separada, nunca borrado automático.

## I–J. Evidencias pendientes y próxima acción

**Pendientes concretos:** conexión/rama GitHub verificadas; entorno aislado real; commit/bundle de producción verificable (sello actual obsoleto); correcciones B1–B5 y tests invertidos; integración PostgreSQL real; artefacto de rollback certificado. Suite previa **757/757, 51 archivos**, evidencia guardada `/tmp/inbound-5g1b-suite.log`; no se reejecutó en esta fase exclusivamente de análisis.

**Próxima acción recomendada:** confirmar repositorio y preparar bajo autorización separada una rama no sincronizada con base QA aislada; corregir y certificar allí antes de autorizar la ventana productiva OFF. No pedir encender ni repetir piloto.

**Estado real verificado:** continuo OFF; control ausente; piloto apagado, alta OFF y consumida_at conservada `2026-10-23T19:22:34.761Z`; único job saliente 1 `*/15 * * * *`, activo e intacto. No hubo implementación, migración, publicación, cambio de secretos o procesamiento en esta fase.

**2F-5G.1C — FALTAN EVIDENCIAS PARA AUTORIZAR CAMBIOS**