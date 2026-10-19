# Actividad 2A — Diseño técnico Kommo → Lovable (solo análisis)

Etiquetas: [V] = VERIFICADO EN CÓDIGO/BD · [P] = PROPUESTA · [D] = REQUIERE DECISIÓN FUNCIONAL. Aprobar este plan NO implementa nada: solo cierra el diseño. La implementación requiere autorización aparte.

## A. Flujo actual
- [V] `kommo-inbound` guarda el evento en `kommo_eventos_inbound` (UNIQUE `dedupe_key`). No procesa.
- [V] `kommo-process-inbound` (manual, sesión + `alquileres:write`): claim atómico → guard de orden `decidirOrden` → lee Lead y contacto principal de Kommo → `buscarCandidatos` (index.ts L30-39: contacto, `dni` exacto con trim, teléfono por `phoneVariants`, `limit 5`) → `emparejarCliente` (`_shared/inbound.ts` L242-263) devuelve `ok` / `sin_candidatos` / `ambiguo` / `conflicto` → upsert `kommo_prereservas` por `kommo_lead_id`.
- [V] Con `sin_candidatos` NO crea cliente; la prereserva queda sin `cliente_id` (estado `completa` si no faltan campos, porque `matchBloquea` solo se activa con ambiguo/conflicto).
- [V] HALLAZGO: la RPC `convert_kommo_prereserva` (desplegada) YA crea cliente al convertir si no encuentra uno, y su búsqueda usa `ORDER BY created_at LIMIT 1` por contacto → DNI → teléfono (3 `LIMIT 1` en BD). Es decir, en la conversión elige el más antiguo aunque haya varios: no es inequívoca. Además no se detectó referencia a `v_pre.cliente_id` en el cuerpo desplegado; hay que confirmar si respeta el cliente elegido por el operador. [V parcial — confirmar leyendo el cuerpo completo antes de implementar]
- [V] La RPC escribe `clientes.kommo_lead_id` (referencial, `COALESCE`) y conserva `v_pre.kommo_lead_id` en `alquileres`.

## B. Cambio mínimo propuesto [P]
1. En `kommo-process-inbound`, tras `emparejarCliente`: si `motivo === 'sin_candidatos'` y los datos mínimos son válidos → crear cliente; si no son válidos → `requiere_revision`.
2. Mover la decisión de cliente al procesador inbound y hacer que la RPC de conversión use `kommo_prereservas.cliente_id` cuando exista, y que su búsqueda de respaldo sea inequívoca (o falle a revisión) en lugar de `LIMIT 1`.
3. Merge conservador ya existente (`mergeCamposCliente`): sobre cliente existente solo completar `kommo_contact_id` si está vacío.

## C. Archivos/tablas afectados
- Modificar [P]: `supabase/functions/kommo-process-inbound/index.ts`; `supabase/functions/_shared/inbound.ts` (función pura de “datos mínimos para alta”); RPC `convert_kommo_prereserva` (migración); `src/test/inboundF21.test.ts`.
- No tocar [V]: `kommo-inbound`, `kommo-webhook.ts`, `kommo-send-contrato`, `kommo-retry-queue`, `contrato-lead.ts`, `envio-cola.ts`, `ContractPDF.ts`, `contratos`, firmas ACEPTADO/RECIBÍ, wizard.
- Tablas: `clientes` (insert), `kommo_prereservas` (cliente_id, cliente_match_origen = `NUEVO`), `kommo_eventos_inbound` (sin cambios de esquema).

## D. Reglas de matching
- Prioridad contacto → documento → teléfono, ambiguo y conflicto a revisión: [V] ya implementado en `emparejarCliente` (incluye conflicto cuando otro criterio apunta a otro cliente).
- Faltante: [P] normalizar documento con `normalizarDoc` (hoy solo `trim`, no quita espacios ni pasa a mayúscula) y validar con la regla de `docValido` (7–12 dígitos o alfanumérico 8–12).
- Riesgo de datos [V]: hoy hay 2 `kommo_contact_id` repetidos y 2 DNI activos repetidos en `clientes`; esos casos darán `ambiguo` (correcto, fallar seguro).
- Sin coincidencias → crear [P]. Ambiguo/conflicto → no crear, `requiere_revision` [V ya existe].

## Creación automática del cliente
- Disponibles desde Kommo [V]: nombre (contacto o Lead), teléfono (`PHONE`), DNI (`KOMMO_FIELD_DNI`), dirección (`KOMMO_FIELD_DIRECCION`), `kommo_contact_id`.
- Obligatorio en BD [V]: solo `nombre` (NOT NULL, sin default); `activo` default true; `acepta_datos_personales` default false. Sin índices UNIQUE en `dni`, `telefono` ni `kommo_contact_id`.
- Nombre [P]: MAYÚSCULAS y trim; no usar el nombre del Lead si es genérico. [D] ¿se acepta el nombre del Lead si el contacto no tiene nombre?
- Documento [P]: guardar normalizado solo si `docValido`; si es inválido, `null` y `requiere_revision`. Nunca inventar.
- Teléfono [P]: guardar normalizado solo si `telefonoValido`; `username` de WhatsApp nunca sustituye.
- Dirección [P]: MAYÚSCULAS si viene; si no, `null`.
- Consentimiento [P]: `acepta_datos_personales = false` siempre, salvo campo expreso de Kommo. [D] ¿existe ese campo en Kommo?
- `kommo_contact_id` [P]: obligatorio para crear automáticamente (sin contacto → revisión).
- `clientes.kommo_lead_id` [D]: recomendación no escribirlo en el alta (es referencial y genera confusión); hoy la RPC sí lo escribe.
- `kommo_prereservas.cliente_id` = id creado, `cliente_match_origen = 'NUEVO'`.
- [D] Mínimo para crear: ¿nombre + teléfono válido + contacto, o también documento obligatorio?

## E. Idempotencia y errores
- [V] Reutilizable: `dedupe_key` UNIQUE (evento exacto), claim atómico por evento, UNIQUE `kommo_lead_id` en prereservas, guard de orden, “no pisar cliente_id previo”.
- [V] `dedupe_key` NO basta: dos eventos distintos del mismo contacto (otro Lead u otra etapa) pueden crear dos clientes, y no hay UNIQUE en `clientes.kommo_contact_id`; dos procesos concurrentes crearían duplicados.
- [P] Protección mínima: índice único parcial en `clientes(kommo_contact_id) WHERE activo AND kommo_contact_id IS NOT NULL` + insertar con “on conflict → releer y vincular”. Requiere migración y antes resolver los 2 duplicados existentes [D].
- Fallo tras crear cliente y antes de prereserva: el reintento encuentra al cliente por contacto (prioridad 1) y lo vincula; no duplica.

| Caso | Estado | Reintentable | Usuario |
|---|---|---|---|
| API Kommo caída | evento `error` + backoff | Sí (máx. 5) | No |
| Datos incompletos | prereserva `requiere_revision` | No | Sí |
| Documento inválido | `requiere_revision`, sin crear | No | Sí |
| Teléfono inválido | `requiere_revision`, sin crear | No | Sí |
| Contacto sin información | `requiere_revision` | No | Sí |
| Conflicto doc/teléfono | `requiere_revision` | No | Sí |
| Error insertando cliente | evento `error` | Sí | Si se agota |
| Evento reintentado/duplicado | dedupe o `ignorado` | — | No |
| Fallo entre cliente y prereserva | `error`; reintento vincula por contacto | Sí | No |

## F. Matriz de pruebas
1. Nuevo con DNI + teléfono → crea 1 cliente, prereserva `completa`, origen NUEVO.
2. Nuevo sin DNI, teléfono único → [D] crea sin DNI o revisión.
3. Vinculado por contacto → reutiliza, origen CONTACTO, sin sobrescribir.
4. Existente por documento → vincula, completa `kommo_contact_id` vacío.
5. Existente por teléfono → vincula, origen TELEFONO.
6. Doc y teléfono → clientes distintos: `conflicto`, sin crear.
7. Dos clientes con el mismo teléfono: `ambiguo`, sin crear.
8. Webhook duplicado: rechazado por `dedupe_key`, 0 clientes nuevos.
9. Reprocesar evento: cliente_id previo intacto, 0 clientes nuevos.
10. Convertir prereserva: alquileres con el mismo `kommo_lead_id` y el `cliente_id` de la prereserva.
Extra: dos procesos concurrentes mismo contacto → 1 cliente.

## G. Rollback
- Sin cambios en outbound, contratos, ACEPTADO/RECIBÍ [V por alcance].
- Interruptor por configuración para desactivar el alta automática (vuelve al comportamiento actual) [P].
- Redesplegar la versión anterior de `kommo-process-inbound` y de la RPC; el índice único es aditivo y puede eliminarse. Clientes creados quedan marcados por `cliente_match_origen = 'NUEVO'` para revisión.

## H. Estimación (esfuerzo Medio)
- Código: 4–6 h · Pruebas técnicas: 3–4 h · Correcciones: 2–3 h · Despliegue/validación con Lead de prueba: 2–3 h. Total 11–16 h efectivas (≈3–4 días en paralelo con otros clientes).

## I. Decisiones pendientes [D]
1. Datos mínimos para crear cliente (¿documento obligatorio?).
2. Usar nombre del Lead si el contacto no tiene nombre.
3. Campo de consentimiento en Kommo.
4. Escribir o no `clientes.kommo_lead_id`.
5. Qué hacer con los 2 contactos y 2 DNI duplicados antes del índice único.
6. Corregir la RPC de conversión (`LIMIT 1` y uso del cliente elegido) en esta fase.
7. Externos: webhook, etapa de toma de datos y campos en Kommo configurados.
