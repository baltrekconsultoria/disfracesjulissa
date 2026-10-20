# FASE 2C — Corrección funcional y hardening mínimo

> Informe histórico previo a 2C-W. El cierre actualizado, campo autorizado y suite 542/40 se documentan en `fase-2cw-referencia-contractual.md`; las restricciones y bloqueos descritos abajo corresponden a la ejecución original.

## Resultado

**FASE 2C TIENE BLOQUEOS.** Las correcciones locales pasan las pruebas; no se declara completa la creación segura de Leads nuevos.

No hubo despliegue, publicación, llamadas reales a Kommo, cambios de datos productivos, contratos/PDF/WhatsApp reales, activación inbound ni scheduler. No se aplicaron migraciones ni se crearon campos remotos.

## A. Defectos corregidos

- Respuesta HTTP 200 malformada: error reintentable, nunca ausencia de Contactos/Leads.
- Listado válido vacío y HTTP 204 en búsquedas: ausencia legítima.
- Timeout centralizado de 15 segundos con AbortController, incluido consumo del cuerpo.
- Verificación de Lead: solo HTTP 404 real se convierte en inexistencia; timeout/red/429/5xx/respuesta inválida conservan error de verificación.
- Lead persistido: comprobar identidad y contacto principal antes de reutilizarlo; sin fallback que cree otra identidad.
- Contact ID protegido por compare-and-set y relectura.
- Lead único obligatorio; múltiples requieren selección explícita incluso en modo local y antes del payload final.
- Reconsulta de Leads abiertos y asociación contractual antes de reutilizar.
- Contact POST incierto: espera de 1 segundo, resolución exacta y ningún segundo POST automático.
- Exclusión persistente entre workers por cliente y contrato, también ante creación remota seguida de fallo al guardar localmente.

## B. Archivos

Código: `supabase/functions/_shared/kommo.ts`, `contact-cas.ts` (nuevo), `crm-claim.ts` (nuevo), `contrato-lead.ts`; `supabase/functions/kommo-validate-lead/index.ts`; `src/lib/kommoPresencial.ts`; `src/components/alquileres/AlquilerWizard.tsx`.

Pruebas: `src/test/kommoContratoLead.test.ts`, `kommoWizardFase2B.test.tsx`; nuevos `kommoHardeningFase2C.test.ts`, `kommoMultiDisfrazFase2C.test.tsx`, `kommoValidateFase2C.test.ts`.

Documentación: `AGENTS.md`, `roadmap.md`, este informe; restricciones persistentes del proyecto actualizadas.

## C. Semántica de errores

| Resultado | Tratamiento |
|---|---|
| 200 válido con lista vacía / 204 en búsqueda | Ausencia legítima |
| 200 inválido | `invalid_response`, reintentable |
| Timeout / red | `timeout` / `network`, reintentable |
| 429 / 5xx de lectura | Error temporal, reintentable |
| 404 real de Lead | `lead_not_found`; no creación alternativa |
| 401 / 403 | Error de acceso, no reintentable |
| POST Contacto timeout/red/5xx/200 inválido | Relectura segura; recuperación o resultado incierto |
| POST Contacto 400 determinista | Sin reconciliación ni segundo POST |
| Identidad incompatible o ambigua | Bloqueo, sin sustitución |
| Claim ocupado/huérfano | Bloqueo y reconciliación explícita; no recuperación automática por antigüedad |

## D. Identidad

Contacto A en cliente y Lead con Contacto B: bloquea sin sobrescribir. Si el cliente no tiene Contact ID, el resolvedor exacto debe producir inequívocamente el contacto principal del Lead. Ambigüedad, conflicto, respuesta incompleta o identidad no demostrable bloquean.

La búsqueda y creación de DNI usan `KOMMO_FIELD_DNI` y la misma normalización de documento, sin ID alternativo. Lectura exacta se realiza sobre ese campo. No se añadió actualización de datos maestros del Contacto: no hay sincronización master ni nueva operación PATCH de DNI en esta fase.

Teléfonos locales no normalizables no se emplean para matching CRM: se usa documento si existe; sin identificador suficiente no se asocia una identidad arbitraria. La validación general del teléfono local no se amplió.

## E. CAS

NULL→X escribe solo en cliente activo sin Contact ID; X→X es éxito idempotente tras relectura; X→Y bloquea. Cero filas requiere relectura: X confirma, Y bloquea, NULL/error exige reintento. Misma implementación en asistente y flujo contractual.

## F. Lead único y varios

Un Lead único detectado y validado no puede descartarse al cambiar a cliente local. Con varios, no existe selección arbitraria: sin selección no se ejecuta `createGrupo`; seleccionado y verificado, el payload conserva exactamente ese Lead. Errores temporales conservan cliente e identificadores y permiten reintentar.

## G. Recuperación de Contacto

Ante POST incierto se espera 1 segundo y se busca por documento/teléfono exactos. Un único compatible se recupera; ausencia, ambigüedad o fallo de lectura dejan creación incierta y retienen exclusión. Si el POST devuelve ID confirmado o recuperado pero falla la persistencia local, se retiene igualmente la exclusión. Respuestas 4xx deterministas no activan esta recuperación.

## H. Recuperación de Lead — BLOQUEADA

Se inspeccionó el mapeo contractual existente: `KOMMO_FIELD_CONTRATO` se escribe después de crear el Lead. No hay evidencia suficiente de una referencia determinista escrita en el POST y consultable para recuperar exactamente la creación incierta.

Por ello, cero Leads abiertos termina en bloqueo concreto y **no se ejecuta POST Lead**. No se inventó un campo, no se correlacionó por nombre ni se tomó el único Lead como prueba de creación propia. Los tests de recuperación de POST Lead por referencia no se presentan como aprobados: ese camino no está implementado y requiere validación autorizada del mapeo existente.

## I. Concurrencia

Se reutiliza `app_internal_config`, almacén con clave única y acceso de servicio, para claims cliente/contrato. Dos inserciones con exclusión única protegen toda la ventana remota: si no se consiguen ambas claves, no se ejecuta el trabajo CRM. Liberación únicamente con clave y valor del propietario.

No hay lease expirable, advisory lock corto ni rescate automático: worker caído o resultado incierto deja bloqueo hasta reconciliación del operador. Esto prioriza seguridad frente a disponibilidad. Pruebas locales cubren dos workers, ACEPTADO/RECIBÍ, mismo cliente con contratos distintos y reintentos tras resultado incierto.

Limitación: no hubo ensayo concurrente contra almacenamiento real ni workers desplegados; la revisión operativa queda pendiente. No se implementó pantalla ni RPC de desbloqueo automático.

## J. Dos contratos del mismo cliente

Comparten exclusión por cliente y deben reutilizar la misma identidad confirmada. Se reconsultan Leads; uno ya asignado a otro contrato vigente bloquea con decisión requerida. No se comparte automáticamente por carrera ni se crea uno nuevo como escape. Claims retenidos también bloquean otro contrato del cliente hasta reconciliación.

## K. Tests permanentes y regresión

- API: 200 inválido/vacío, timeout, 429, 5xx, 404; handler real ejecutado con dependencias locales y solicitudes sintéticas.
- Identidad compatible/incompatible, ruta persistida, CAS, Lead único y múltiples, reintento y respuestas obsoletas.
- Contacto: POST perdido recuperado/no recuperado, 400 determinista, 200 POST malformado, fallo posterior de persistencia.
- Concurrencia: misma operación y contratos distintos; exclusión compartida ACEPTADO/RECIBÍ; retención tras incertidumbre.
- `?lead_id=2`: parsing, asistente montado, selección de cliente, verificación, confirmación y payload final con Lead 2; conflicto bloquea. Página completa con router real no ensayada.
- Hook real de creación del grupo con almacenamiento simulado: exactamente dos disfraces, mismo número de contrato, cliente y Lead; un único contrato.

**No confundir estas pruebas con E2E productivo.** Los servicios, firma, generación PDF y envío están sustituidos por dobles; no se ejecutó un flujo autenticado real de contrato.

## L. Suite y compilación

- **524 pruebas aprobadas en 39 archivos; 0 fallos.** Frente a 483/36: +41 casos netos, +3 archivos.
- Compilación/typecheck automáticos: **build OK**, último registro comprobado `2026-10-20T16:54:29Z`.
- Advertencias de suite: **24** por descripción accesible de diálogos y **17** por actualizaciones fuera de `act`; no fallan la suite y siguen pendientes. Parte existía antes y parte corresponde a la cobertura ampliada.
- Sin build/typecheck manual ni comprobación Deno desplegada. No se atribuye validación remota a estas pruebas.

## M. Bloqueos y siguiente autorización

1. Validar de forma autorizada el campo/referencia contractual existente de Kommo y su capacidad de correlación determinista; después implementar recuperación de Lead, o mantener el bloqueo seguro.
2. Autorizar posteriormente QA operativo y despliegue si se desea verificar concurrencia/claims con los servicios reales. No se ejecutará por inferencia.
3. Inbound `mainContactId` sigue como deuda preexistente, sin cambios; revisar antes de activar procesamiento automático. Inbound y scheduler permanecen fuera de alcance.

**FASE 2C TIENE BLOQUEOS.**