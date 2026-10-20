# FASE 2C-W — Referencia contractual determinista

## A–C. Campo y configuración autorizados

- GET inicial: 34 campos de Leads. Campos de eventos checkbox, archivos/PDF, URL y el campo genérico de prueba no equivalen a referencia contractual; no existía candidato equivalente.
- Único POST real: `/api/v4/leads/custom_fields`, HTTP 200. Nombre **Referencia contrato Lovable**, tipo **text**, entidad **leads**, ID público **3904935**.
- GET posterior confirmó el ID, nombre y tipo; 35 campos.
- `KOMMO_FIELD_CONTRATO` ausente en la lista inicial de 19 variables; creada mediante gestor seguro sin sobrescribir. Lista posterior: presente, 20 variables.
- Operaciones de este turno sobre Leads existentes: **0**. Valores históricos escritos/backfill por este turno: **0**. No se crearon Leads, se enviaron documentos o mensajes, ni se modificaron etapas/Salesbots/plantillas.
- Ninguna integración de Salesbot/plantilla en el código del proyecto referencia el nuevo ID. Configuración Salesbot remota: **no determinable**; no se modificó.

## D–E. Algoritmo final

1. Mantener prioridad del Lead persistido del contrato: validar existencia, embudo, contacto principal y compatibilidad de identidad; jamás sustituir por otro.
2. Sin Lead persistido: resolver Contacto con garantías 2C y persistir Contact ID por CAS.
3. Leer **todas** las páginas de Leads del Contacto (`filter[contacts_ids][]`, `with=contacts`, 250 por página, hasta 100 páginas; exceder el límite produce error, no ausencia).
4. Filtrar por embudo configurado y comparar exclusivamente valor text exacto del campo contractual: `000650 != 650`. No usar título, PDF, UUID, evento, cliente ni cantidad de Leads abiertos como prueba de recuperación.
5. Un match: validar otra vez Contacto/embudo/referencia, comprobar asociación contractual y persistir IDs. Dos o más: integridad, sin POST. Cero: revalidar candidatos abiertos **sin referencia**; varios exigen selección, único compatible se conserva. Leads con referencia de otro contrato no son candidatos automáticos.
6. Solo con exclusión adquirida y sin match/candidato reutilizable: **un POST** de Lead, incluyendo referencia exacta en `custom_fields_values` desde su nacimiento.
7. Timeout (15 s), red, 5xx o respuesta exitosa malformada: esperar 1 s y releer por referencia. Un match se recupera; múltiples generan conflicto y retención; ausencia o lectura incierta produce error reintentable incierto y retención, sin segundo POST.

## F. Concurrencia, retry y condición de nuevo POST

Se conservan claves persistentes únicas por cliente y contrato en `app_internal_config`, sin expiración ni apropiación de otro dueño. Solo el dueño libera sus claves mediante comparación exacta de valor.

Ante claim ocupado/retenido, recuperación separada **sin POST/PATCH remoto**: hasta tres relecturas, separadas por 1 s, del Contact ID local y referencia exacta remota. Puede persistir IDs idempotentemente; no roba ni libera el claim original. ACEPTADO/RECIBÍ concurrentes recuperan la misma referencia, o el segundo termina reintentable si el primer resultado aún no es visible; nunca crea sustituto.

Un reintento que encuentra referencia puede terminar aunque el claim siga retenido. Si sigue ausente, **ningún número de intentos ni tiempo transcurrido habilita otro POST**. Un nuevo POST solo está autorizado cuando ambas claves se adquieren normalmente, después de liberación confirmada por su dueño tras un fallo determinista sin resultado incierto, o tras reconciliación explícita autorizada del operador que pruebe ausencia de efecto remoto y libere la protección. No se implementó ni ejecutó desbloqueo de claims retenidos. Retener puede bloquear nuevas operaciones del mismo cliente: elección deliberada de seguridad sobre disponibilidad.

## G. Leads preexistentes

Sin referencia: siguen siendo válidos, incluso sin configuración de ese campo si ya hay Lead persistido. Con otra referencia: se conservan IDs y valor remoto, se registra advertencia interna; no se añade regla retroactiva ni sobrescritura. El PATCH de envíos excluye completamente el campo contractual.

## H–I. Evidencia local

- Baseline canónica: 524 pruebas / 39 archivos.
- Archivo nuevo: `src/test/kommoReferenciaFase2CW.test.ts`, **18 pruebas**: POST con referencia, búsqueda previa, timeout/red/5xx/200 malformado recuperados, timeout ausente, duplicados previos/post incierto, concurrencia, retry tardío/ausente, dos contratos mismo Contacto, ceros/embudo/título, históricos con/sin referencia, persistencia fallida y paginación.
- Fase 2C + nuevas: **74 aprobadas / 5 archivos**.
- Suite completa: **542 aprobadas / 40 archivos**, cero fallos (log de ejecución 2026-10-20T17:16:08Z, 17.78 s).
- Compilación automática: **build OK**, registro observado 2026-10-20T17:15:44Z. No build/typecheck manual ni despliegue Deno.
- Avisos de accesibilidad y `act` siguen sin bloquear la suite. QA se limita a dobles locales; **no** constituye un E2E autenticado productivo.

## J. Revisión previa a despliegue

- Campo creado y variable ya configurada, pero cambios de funciones/frontend **no desplegados ni publicados**.
- Revisar compatibilidad de las funciones productivas antes de habilitar envíos: la versión fuente anterior del PATCH incluía opcionalmente `KOMMO_FIELD_CONTRATO`; configurar la variable puede habilitar esa escritura si esa versión está desplegada. La versión remota no fue inspeccionada y no se puede afirmar ausencia de escrituras de procesos externos. Los ceros anteriores describen **las acciones de este turno**, no actividad de otros workers.
- En el despliegue posterior autorizado deben entrar juntos resolvedor, helper de referencia, cliente API, claims y exclusión del campo en PATCH. Congelación/revisión de envíos históricos y QA operativo requieren autorización posterior; no se alteraron colas ni datos ahora.
- Claims inciertos sin referencia siguen requiriendo reconciliación manual explícita; no hay liberación automática ni pantalla/RPC nueva.
- Inbound, alta automática y scheduler no se tocaron; deuda `mainContactId` fuera del alcance.

**FASE 2C CERRADA — LISTA PARA REVISIÓN DE DESPLIEGUE** (código local y pruebas; no habilitación productiva).