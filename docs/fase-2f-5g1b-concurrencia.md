# 2F-5G.1B — Auditoría reproducible, correcciones productivas detenidas

## A. Bloqueos originales confirmados

Se auditaron el código actual y diez escenarios deterministas con pausas/barreras. No se presume que 747 pruebas generales equivalgan a certificación de concurrencia de PostgreSQL.

| Brecha | Ruta/función afectada | Operación concreta | Evidencia |
|---|---|---|---|
| Manual iniciado con OFF continúa después de ON | `kommo-process-inbound/index.ts`, `processRequest`, líneas 148–162; entrada automática 524–543 | Manual solo consulta el singleton, no lo adquiere; continúa junto a automático sobre otros eventos/Leads | Prueba con manual pausado, control activado en memoria y automático completo antes de reanudar manual |
| CAS de Contact no verifica filas | mismo archivo, líneas 360–369 | Otro escritor asigna Contact 888 después de lectura; actualización NULL→777 modifica cero filas, pero se vincula la prerreserva del Contact 777 al cliente ahora 888 | Prueba suspendida justo antes de UPDATE de cliente |
| OFF durante RPC deja efecto parcial y borra intento | mismo archivo, `ensureAutomatic`, alta 397–403 y catch 501–505 | RPC en vuelo crea cliente; guard posterior observa OFF; restaura evento pendiente/0 aunque existió efecto | Prueba pausada dentro de la RPC mock |
| Resultado ignorado no confirmado | `marcarIgnorado`, líneas 258–264; rama fuera de orden 269–280 | Ignora error/filas del UPDATE y responde ignorado aunque fila siga procesando | Inyección de fallo en transición a ignorado |
| Error no persistido deja evento atascado sin lock | catch 507–517; `_shared/automatico-inbound.ts` `withAutomaticWorker`, líneas 55–59 | Falla checkpoint de error; `finally` libera singleton; siguiente automático excluye procesando y no rescata | Inyección de fallo y segunda llamada mock |

Adicionalmente se confirma por código SQL real leído que el rescate manual es global y no invalida generaciones. El timestamp del claim protege cierre del evento, **no** creación del cliente ni escritura de prerreserva de un worker rescatado y tardío. Las escrituras de alta, prerreserva y cierre son commits independientes.

## B. Correcciones efectivamente implementadas

**Solo pruebas y documentación.** Se mejoró el simulador con hook asíncrono antes de operaciones para forzar intercalaciones concretas; se corrigió orden numérico del assert y el comentario que confundía fuente de trabajo con release desplegado. No se editó ninguna función en esta fase.

Motivo: la documentación oficial consultada confirma que las funciones Cloud se despliegan automáticamente al editar. El usuario exige detenerse antes de una edición que despliegue. No existe autorización para esa mutación. Por ello tampoco se aplicaron migraciones, se ejecutaron funciones productivas ni se hizo publicación.

**Rectificación de 2F-5G.1:** el informe anterior decía “sin despliegue” porque no se llamó una herramienta de despliegue; eso no certifica ausencia de despliegue automático. El release remoto de aquellos cambios queda **no verificado**. No se atribuye a esta fase un release nuevo ni se afirma revertir cambios.

## C. Protecciones existentes comprobadas, no nuevas correcciones

- Singleton automático: un segundo cron es rechazado mientras el primero está realmente suspendido en una lectura remota.
- Claim CAS de evento: dos manuales con lecturas de candidatos sincronizadas consumen un solo intento y uno gana.
- Dos eventos de un Lead y cron superpuesto: una prerreserva, un cliente, marca temporal final más reciente.
- Dos Leads de un Contact mientras la primera RPC está suspendida: segundo automático rechazado; ejecución posterior reutiliza el cliente, manteniendo Leads propios.
- Conversión concurrente justo antes del CAS: fila convertida y contrato permanecen; evento queda en error para revisión.
- Corte histórico, estados finales, OFF al inicio, backoff, máximo 5, fallo parcial recuperable y lock retenido ya tenían pruebas.

Las lecturas de catálogos productivos confirman UNIQUE real en `app_internal_config.key`, `kommo_eventos_inbound.dedupe_key` y `kommo_prereservas.kommo_lead_id`. La definición real de alta confirma lock de Contact y documento con relectura; **no falta esa RPC**. Su lock no cubre teléfono entre escritores de Contacts distintos/documentos distintos o ausentes. La ausencia de índice de cliente no implica que un mismo Contact se duplique entre dos llamadas a esa RPC: su lock ya cubre ese caso.

## D. Propuestas mínimas no aplicadas

### Cambios de código bloqueados por despliegue

1. Usar el mismo singleton para manual y automático y releer control después de adquirirlo; el manual bloqueado no debe ejecutar el rescate global.
2. UPDATE de Contact con retorno de filas; si cero, releer cliente y aceptar solo Contact idéntico, de otro modo revisión/conflicto antes de vincular.
3. Comprobar error y filas en todas las transiciones ignorado/error/stop y en auditoría de ejecución; no anunciar estado persistido sin confirmarlo. Retener exclusión cuando quede escritura incierta, con reconciliación explícita.
4. Diferenciar parada anterior a cualquier escritura de parada posterior a efecto; no restaurar intentos a cero después de alta. Preservar evidencia de efecto parcial y permitir recuperación idempotente acotada.

### Migración propuesta, NO aplicada

Extender la infraestructura existente, sin segunda cola ni segundo procesador:

- Claim de evento y generación/fencing compartidos entre manual, automático y recuperación; revalidación de configuración/corte en la misma transacción que autoriza el claim. Un rescate debe invalidar generación y todas las persistencias deben verificarla.
- Frontera transaccional de persistencia inbound que bloquea evento, control vigente y prereserva, verifica ocupación local del Lead/estado no convertido y ejecuta alta o vinculación inequívoca + escritura de prerreserva + cierre confirmado juntos. Reutilizar la RPC existente de alta; no crear clientes fuera de ella.
- Fortalecer lock/relectura de teléfono normalizado dentro de alta cuando ese criterio determina identidad; evaluar todos los escritores que deban compartirlo sin cambiar integración presencial en esta fase. No crear UNIQUE destructivo sobre históricos.
- Fencing de OFF por control exacto dentro de transacción. Definir semántica: después de que se confirme el apagado no comienzan nuevas persistencias autorizadas; una transacción autorizada/ya comprometida antes de OFF no se deshace retroactivamente. No prometer atomicidad con Kommo remoto.

Antes de redactar/aplicar SQL definitivo: autorización de migración y pruebas en base aislada con dos conexiones reales. Ningún cambio de RLS de otras tablas está propuesto ni aplicado.

## E–F. Pruebas y resultados

**757/757 aprobadas, 51 archivos.** Diez pruebas nuevas (archivo actual: 48 casos). Las pruebas “CONFIRMED GAP” son de caracterización: pasan porque reproducen el defecto esperado; **no** significan que se cerró. Las cinco caracterizaciones no deben usarse como criterios de aprobación de activación; al corregir deben invertirse para exigir el comportamiento seguro.

Suite final `/tmp/inbound-5g1b-suite.log`, duración 37.41 s. Compilación/typecheck automáticos: `build OK` a 2026-10-23T19:42:43Z. No se ejecutaron build/typecheck manuales por restricción del entorno. Primera ejecución focalizada detectó únicamente orden lexicográfico del assert (1000 antes de 999); corregido a orden numérico, suite final pasó.

Se probaron handlers del código de trabajo compilados en memoria con Kommo y Data API simulados. Barreras asíncronas demuestran llamadas solapadas, no solo `await` secuenciales. No prueban locks reales, aislamiento SQL, CORS/imports Deno desplegados ni respuesta HTTP productiva. Catálogos SQL son evidencia real de definición, **no** ejecución concurrente.

## G. Archivos y despliegue

Modificados: `src/test/automaticoInbound2F5G.test.ts`, `roadmap.md`, memoria de restricciones y este informe `docs/fase-2f-5g1b-concurrencia.md`. Funciones y SQL no editados en 2F-5G.1B; ninguna solicitud de despliegue/publicación.

## H. QA técnico y QA funcional

QA técnico pendiente: aplicar correcciones autorizadas, integrar SQL transaccional en entorno aislado, dos conexiones/instancias reales, timeout/recuperación con worker tardío, cambio OFF durante commit, fallo de cierre, entrada pública rechazada y diagnóstico de release nuevo apagado. No necesita WhatsApp ni reutilizar piloto.

QA funcional del cliente: tras autorización separada, nuevos Leads QA desde Kommo, comprobar identidad/prerreserva leídas en `/prereservas`, datos comerciales incompletos en revisión y contrato aún manual. No probar captura Salesbot ni entrega WhatsApp sin evidencia. El piloto anterior ya certificado no se repite.

## I–J. Estado y dictamen

Lectura productiva en esta fase: control continuo **ausente ⇒ OFF**; piloto habilitado=false, alta=false, consumida_at conservada `2026-10-23T19:22:34.761Z`; único cron job 1 saliente `kommo-retry-queue`, `*/15 * * * *`, activo. No se escribieron registros productivos ni se tocaron Lead, Contact, evento, cliente o prerreserva del piloto.

**NO-GO para certificar el despliegue controlado de este código como solución de concurrencia.** OFF sigue siendo contención, pero no convierte las cinco brechas reproducidas en correcciones. La prohibición de despliegue automático impide aplicar ahora los cambios mínimos; las modificaciones SQL exigen autorización aparte.

**2F-5G.1B BLOQUEADA — DETALLAR RIESGOS PENDIENTES**