# Checkpoint de Cierre Técnico — Integración Lovable ↔ Kommo

> **Alcance:** Outbound (Lovable → Kommo). Cierre técnico de la integración de envío de contratos de alquiler y movimiento de etapas de leads.
>
> **Fecha de cierre:** 2026-08-28 (UTC).
>
> **Modo:** SOLO LECTURA / DOCUMENTACIÓN. No se modificó código, SQL, Secrets ni configuración operativa para producir este documento.

---

## 0. Declaración de cierre

```
NO QUEDAN BRECHAS TÉCNICAS DE DESARROLLO/CONFIGURACIÓN PARA EL
ALCANCE OUTBOUND CONFIRMADO. PENDIENTE VALIDACIÓN FUNCIONAL.
```

El pipeline outbound (upload → checkpoints duales → attach verificado → notas → etapa fail-closed con verificación) está completo, desplegado y con Secrets productivos configurados. Lo único pendiente es la validación funcional en vivo contra Kommo (sección 8).

---

## 1. Arquitectura outbound actual

Flujo end-to-end del envío de un contrato (momento `ACEPTADO` o `RECIBI`) desde Lovable hasta Kommo:

```
Lovable (AlquilerWizard / EntregaRecibiDialog)
  │  firma del contrato → genera PDF snapshot
  ▼
PDF (jsPDF) → subido a Supabase Storage (bucket "contratos")
  │
  ▼
Tabla `kommo_envios` (fila en estado "pendiente")
  │  claim atómico pendiente→procesando (incrementa intentos)
  ▼
Kommo Files API
  │  upload (POST /files)  →  devuelve file_uuid (NO version_uuid)
  │  GET /files/{file_uuid} →  devuelve version_uuid real
  ▼
Checkpoints duales persistidos en `kommo_envios`:
  • kommo_file_uuid
  • kommo_version_uuid
  (antes del attach: fail-closed si el UPDATE falla)
  ▼
Attach  →  POST /leads/{leadId}/files  (usa file_uuid)
  ▼
leadHasFile  →  GET /leads/{leadId}?with=files  (verifica adjunto real)
  │  si no aparece → error (revisar scope "Access to files")
  ▼
Notas
  • addLeadAttachmentNote  (tipo "attachment", refiere file_uuid/version_uuid/file_name)
  • addLeadNote            (resumen del contrato en texto)
  ▼
Stage (movimiento de etapa, fail-closed)
  • GET previo del lead (valida id + pipeline)
  • Idempotencia: si ya está en (pipeline, stage) objetivo → no PATCH
  • PATCH con status_id + pipeline_id
  • verifyLeadStageWithBackoff (3 lecturas)
  ▼
`kommo_envios` → estado "enviado_kommo", enviado_kommo_at, respuesta JSON
```

Componentes clave:

- **Frontend:** `src/lib/kommoContrato.ts`, `src/lib/kommoLead.ts`, `src/hooks/useAlquileres.ts`, `src/hooks/useKommoEnvios.ts`, `src/components/alquileres/AlquilerWizard.tsx`, `src/components/alquileres/EntregaRecibiDialog.tsx`, `src/components/alquileres/KommoPendientesPanel.tsx`, `src/components/alquileres/KommoEnvioStatus.tsx`.
- **Edge Functions (outbound):** `supabase/functions/kommo-send-contrato/index.ts` (disparo/reintento manual), `supabase/functions/kommo-retry-queue/index.ts` (cron).
- **Shared:** `supabase/functions/_shared/kommo.ts` (Kommo Files/Leads API + etapa), `supabase/functions/_shared/envio-cola.ts` (cola, claim, checkpoints, stage), `supabase/functions/_shared/contrato-lead.ts` (resolución lead ↔ contrato).

---

## 2. Causa raíz resuelta de Files API

**Síntoma:** tras un upload exitoso, la resolución del `version_uuid` fallaba de forma consistente (Clasificación D/C/B según el filtro usado), impidiendo completar el attach.

**Causa raíz confirmada por sondeo real contra Kommo Files API:**

> El campo `last.uuid` devuelto por `POST /files` (el upload) es el **`file_uuid`** del archivo, **no** su `version_uuid`. El código anterior trataba ese valor como `version_uuid` y luego intentaba resolver el `file_uuid` buscándolo por nombre/versión en el listado — la búsqueda nunca coincidía porque el identificador ya en mano era el `file_uuid` correcto.

**Corrección semántica aplicada:**

1. `uploadFileVersion` devuelve `{ driveUrl, fileUuid }` donde `fileUuid = last.uuid`.
2. `resolveVersionUuidByFile` hace un **GET directo a `/files/{file_uuid}`** y extrae el `version_uuid` real del archivo.
3. Ambos valores se persisten como checkpoints antes del attach.
4. `fetchFileByUuid` valida cualquier checkpoint previo con un GET; si responde 200 se trata como `file_uuid` válido; si responde 404 se clasifica como checkpoint legacy mal etiquetado.

---

## 3. Checkpoints (reanudación sin reupload)

Columnas en `kommo_envios` que actúan como checkpoints del archivo ya subido a Kommo:

- `kommo_file_uuid` — identificador definitivo del archivo en Kommo (reutilizable sin upload).
- `kommo_version_uuid` — versión real del archivo (para notas y validación).

**Recuperación legacy (`classifyLegacyCheckpoint`):** registros históricos pueden tener `kommo_version_uuid` poblado con lo que en realidad es un `file_uuid` (bug previo a la corrección). La lógica de reanudación:

```
A) kommo_file_uuid presente        → reutiliza (sin upload, sin consultas).
B) solo kommo_version_uuid presente → GET /files/{valor}:
       200 → era un file_uuid mal etiquetado → corrige ambos checkpoints, sin reupload.
       404 → checkpoint de versión real → resolución por listado (legacy puro).
C) sin checkpoints                  → upload nuevo + GET /files/{file_uuid} → persiste AMBOS.
```

**Fail-closed de checkpoint:** si el `UPDATE` que persiste el checkpoint falla, el envío aborta con error reintentable en lugar de continuar hacia el attach sin haber guardado el estado.

---

## 4. Idempotencia

El pipeline es idempotente en cada etapa para sobrevivir reintentos seguros:

- **Mismo lead:** la resolución lead ↔ contrato reutiliza el lead existente (no crea leads duplicados). El `kommo_lead_id` se persiste en `kommo_envios` y en `alquileres`.
- **No reupload:** si `kommo_file_uuid` ya existe, se reutiliza el archivo sin subir el PDF de nuevo.
- **Claim atómico:** `claimEnvio` hace un `UPDATE ... WHERE estado IN ('pendiente','error') AND intentos < MAX_INTENTOS` que solo un proceso puede ganar; el resto recibe `null` (skipped).
- **Attach idempotente:** `attachFileToLead` seguido de `leadHasFile`; si el archivo ya está adjunto, Kommo no lo duplica y la verificación pasa.
- **Stage fail-closed (`aplicarEtapaLead`):**
  - `stageId` ausente → solo campos personalizados (best-effort), no se toca la etapa.
  - `stageId` presente exige `KOMMO_PIPELINE_ID` (nunca PATCH con `status_id` sin `pipeline_id`).
  - GET previo del lead: valida `id` y `pipeline_id` (no arrastra leads de otro embudo).
  - Idempotencia: si ya está en `(pipeline, stage)` objetivo → no PATCH.
  - PATCH + `verifyLeadStageWithBackoff` (3 lecturas con backoff acotado).
- **Notas:** ver sección 11 (riesgo aceptado).

---

## 5. Secrets productivos

Los siguientes Secrets están configurados en el proyecto y son leídos por las Edge Functions vía `Deno.env.get(...)`. **Solo se documentan los nombres; nunca los valores.**

| Secret | Uso |
|---|---|
| `KOMMO_ACCESS_TOKEN` | Bearer token para toda llamada a Kommo API. |
| `KOMMO_SUBDOMAIN` | Subdominio de la cuenta Kommo (base URL). |
| `KOMMO_PIPELINE_ID` | Embudo objetivo para el movimiento de etapa (requerido si hay stage configurado). |
| `KOMMO_STAGE_ACEPTADO_ID` | Etapa destino al firmar ACEPTADO. |
| `KOMMO_STAGE_ENTREGADO_ID` | Etapa destino al firmar RECIBI (entrega). |

`KOMMO_FIELD_CONTRATO` está configurada desde Fase 2C-W para el campo text «Referencia contrato Lovable» de Leads (ID público 3904935). En el código pendiente de despliegue solo se escribe en el POST inicial de Leads automáticos y se compara como texto exacto para recuperación; nunca se incluye en el PATCH de envíos ni se exige a Leads históricos.

Otros campos opcionales: `KOMMO_FIELD_CONTRATO_ESTADO`, `KOMMO_FIELD_FECHA_RECOGE`, `KOMMO_FIELD_FECHA_DEVUELVE`.

---

## 6. Cron / Retry automático

- **Mecanismo:** `pg_cron` ejecuta `net.http_post` que invoca la Edge Function `kommo-retry-queue`.
- **Schedule:** `*/15 * * * *` (cada 15 minutos).
- **Autenticación:** la función valida la cabecera `x-cron-token` contra `public.app_internal_config` (`key = 'kommo_cron_token'`); alternativa: usuario autenticado con permiso `alquileres/write` (reintento manual masivo).
- **Token en Vault:** el token del cron se almacena en **Supabase Vault** (`vault.decrypted_secrets`) y el comando del `cron.job` lo lee dinámicamente. **No está embebido como literal en `cron.job`** — mitigación del riesgo de exposición en logs de configuración.
- **Selector de elegibles (`envíosPendientes`):**
  - `estado IN ('pendiente','error')`
  - `reintentable = true`
  - `intentos < MAX_INTENTOS` (5)
  - `proximo_intento_at IS NULL OR proximo_intento_at <= ahora`
  - ordenado por `created_at ASC`, limitado a `MAX_POR_PASADA` (10).
- **Rescate de colgados:** envíos en `procesando` más de 15 min vuelven a `error` reintentable.

---

## 7. Caso validado

**Contrato `000402` / `ACEPTADO`** — validación real contra Kommo (post-corrección de semántica):

- Estado final: `enviado_kommo`.
- Clasificación legacy correcta del checkpoint previo como `file_uuid` (no hubo reupload).
- `version_uuid` real recuperado vía GET al archivo y persistido junto al `file_uuid` antes del attach.
- Kommo aceptó el vínculo (`adjunto = true`) y `leadHasFile` devolvió `true` — **adjunto real verificado**.
- Lead Kommo vinculado: `62620625`.

---

## 8. Pendientes de QA funcional

Pendiente validación funcional en vivo (no requiere desarrollo):

- **Lead QA `62714927`** — caso de prueba designado para el QA end-to-end.
- **ACEPTADO → stage 9:** validar que el movimiento de etapa fail-closed lleva el lead a la etapa configurada para `KOMMO_STAGE_ACEPTADO_ID`.
- **RECIBI → segundo PDF + stage 10:** validar la generación y envío del segundo PDF (RECIBI) y el movimiento a `KOMMO_STAGE_ENTREGADO_ID`.
- **Flujo presencial "se lo lleva ahora":** validar que el toggle en `AlquilerWizard` abre automáticamente el diálogo de entrega tras la firma ACEPTADO, y que el segundo PDF de RECIBI se genera/envía correctamente en el mismo flujo.

---

## 9. Pendientes de decisión

- **WhatsApp automático:** no existe código ni proveedor configurado. El adjunto en Kommo está garantizado, pero el envío automático del contrato por WhatsApp al cliente queda pendiente de decisión de producto (definir proveedor y disparador).

---

## 10. Postproducción

- **45 registros históricos agotados** en `kommo_envios` con `intentos = 5`. El cron los ignora automáticamente (`intentos < MAX_INTENTOS`); no interfieren con la cola. Requieren decisión de reprocesamiento manual o archivo.
- **Inbound (fase futura):** webhook y sincronización inversa Kommo → Lovable permanecen inertes por diseño. No hay código activo; es una fase futura no incluida en el alcance outbound cerrado.

---

## 11. Riesgo aceptado

- **Notas potencialmente duplicables en retry después del attach:** si un envío falla *después* de que `addLeadAttachmentNote`/`addLeadNote` se ejecutaron y antes de persistir `enviado_kommo`, un reintento podría crear notas duplicadas en el lead.
  - **Evaluación:** auditado como **cosmético** (sin impacto funcional ni de datos de negocio). **Sin ocurrencias reales** observadas en los casos validados.
  - **Mitigación mínima recomendada (si surge):** verificar existencia de la nota antes de crearla (opción B de la auditoría de idempotencia de notas). No requiere acción inmediata.

---

## Archivos referenciados (solo lectura)

- `supabase/functions/_shared/kommo.ts`
- `supabase/functions/_shared/envio-cola.ts`
- `supabase/functions/_shared/contrato-lead.ts`
- `supabase/functions/kommo-send-contrato/index.ts`
- `supabase/functions/kommo-retry-queue/index.ts`
- `src/lib/kommoContrato.ts`, `src/lib/kommoLead.ts`
- `src/hooks/useAlquileres.ts`, `src/hooks/useKommoEnvios.ts`
- `src/components/alquileres/AlquilerWizard.tsx`, `EntregaRecibiDialog.tsx`, `KommoPendientesPanel.tsx`, `KommoEnvioStatus.tsx`

---

**Fin del checkpoint.**
