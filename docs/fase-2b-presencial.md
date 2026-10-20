# Fase 2B — resolución presencial segura

## Alcance
Implementación en código y pruebas locales; no despliegue ni publicación, migraciones, cambios de variables, llamadas reales a Kommo ni modificaciones de datos operativos. No sincronización Kommo-master, nuevos cron, cambios de etapas o Salesbots.

## Archivos
- Nuevo `supabase/functions/_shared/contact-resolver.ts`: resolución pura con puertos de lectura.
- `supabase/functions/_shared/kommo.ts`: búsqueda paginada, comparación exacta, reutilización segura sin sobrescribir DNI/teléfono; lectura completa de referencias de Leads.
- `supabase/functions/_shared/contrato-lead.ts`: revalidación de Leads abiertos antes de crear, verificación de identidad persistida y errores de persistencia.
- `supabase/functions/kommo-validate-lead/index.ts`: modos compatibles `{contact_id}` y `{lead_id}`, nuevo `{dni,telefono}` y validación de identidad para selección manual.
- Nuevo `src/lib/kommoPresencial.ts`: interpretación de identidad y reglas de confirmación.
- `src/components/alquileres/AlquilerWizard.tsx`: búsqueda anticipada, persistencia autenticada condicional de Contact ID, selección obligatoria, reintento y descarte de respuestas antiguas.
- Tests: `contactResolverFase2B.test.ts`, `kommoPresencialFase2B.test.ts`, `kommoWizardFase2B.test.tsx`, ampliación de `kommoContratoLead.test.ts`.
- Reglas técnicas en `AGENTS.md` y seguimiento en `roadmap.md`.

## Algoritmo de Contacto
1. ID conocido: GET del Contacto; si no existe o falla, requiere reparación por operador. No sustituir su identidad buscando otro Contacto.
2. Sin ID: búsquedas paginadas por documento normalizado, teléfono peruano normalizado `+51...` y forma nacional. Filtrar TODOS los resultados por igualdad exacta de los valores del campo documento configurado (fallback 3904833) y todos los valores PHONE. Excluir IDs inválidos y contactos eliminados; deduplicar.
3. Cero coincidencias: `sin_candidatos`. Una identidad consistente: `unico`. Varios por un identificador: `ambiguo`. Documento único y teléfono único distintos: `conflicto`.
4. No crear nada en la verificación. Al enviar contrato, solo `sin_candidatos` puede crear un Contacto; `unico` reutiliza; ambigüedad/conflicto bloquean.

## Leads y experiencia
- 0 abiertos en el embudo configurado: crear Lead al enviar contrato.
- 1: selección automática y verificación del Lead y Contacto principal antes de vincular.
- 2+: selector obligatorio; cambiar a cliente local no habilita confirmación. El envío también vuelve a comprobar para no crear un Lead adicional.
- El Contact ID encontrado se guarda mediante sesión y políticas existentes con condición `kommo_contact_id IS NULL`, sin modificar datos personales, consentimiento ni Lead histórico. El UPDATE sigue los triggers de auditoría existentes.
- Fallos de Kommo conservan datos y borrador; se ofrece Reintentar y se bloquea confirmación hasta verificar.
- El Paso 4 deja de pedir un Lead ID opcional; el vínculo se revisa en Paso 2. `?lead_id=` y verificación manual permanecen.
- Respuestas de verificación se aceptan solo si aún coinciden cliente, identificadores, Contact ID y Lead actuales.

## Idempotencia y límites
Se mantienen checkpoints persistidos por contrato y claim atómico por envío de la cola existente. Además se persiste Contact ID antes de crear un Lead y se releen Leads abiertos en reintentos. Las pruebas verifican creación única en reintentos secuenciales. Esto no constituye una garantía distribuida de exactly-once para dos envíos distintos concurrentes o timeout remoto antes de recibir el ID; no se añadió un nuevo sistema de locks o cola en esta fase.

## Rollback
Restaurar las versiones anteriores de los cuatro archivos de ejecución modificados y del wizard; retirar el nuevo resolvedor y helper solo después de retirar sus imports. Restaurar pruebas y reglas correspondientes. No hay migración o limpieza de datos que revertir. Si se autoriza despliegue posterior, desplegar las funciones que importan los compartidos de forma coordinada (validate-lead, sync-lead, send-contrato y retry-queue); mantener errores históricos congelados y no ejecutar la cola para probar.

## Resultado de validación — 2026-10-20
- Suite completa: 36 archivos, 483 pruebas aprobadas; 37 pruebas adicionales respecto de la base de 446.
- Casos C1–C8, L1–L4, W1–W6 y R1–R6 cubiertos, junto con paginación, lectura de 51 Leads, respuesta incompleta, conflicto de IDs persistidos y verificación fuera de orden.
- Integración local del wizard: selección del cliente → guardar solo Contact ID → elegir/verificar Lead → completar fechas/pago → habilitar confirmación; cambiar a local vuelve a bloquear si hay varios Leads.
- Compilación automática del proyecto: `build OK`. No compilación manual.
- Avisos no bloqueantes de pruebas: descripción accesible ausente en diálogos existentes y actualizaciones React fuera de `act` en algunas pruebas; sin errores no controlados.
- No llamadas ni mutaciones reales en Kommo, sin Contactos/Leads reales creados, PDF/envíos/WhatsApp de prueba, variables modificadas, cron, migraciones, despliegue ni publicación.
- QA presencial contra servicios desplegados no ejecutado: espera autorización específica para despliegue y prueba controlada.