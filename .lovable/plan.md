# Inspección: IDs de Kommo (pipeline / etapas)

Modo: SOLO INSPECCIÓN, sin cambios en código ni BD. No se muestran tokens ni secretos.

## Conclusión principal

**Las cuatro variables solicitadas NO están definidas actualmente** en el entorno del
proyecto (ni como secrets de Edge Functions, ni en `.env`, ni en `supabase/config.toml`,
ni en la tabla `app_internal_config`). En runtime se resuelven a `null` (función `envNumber`
devuelve `null` cuando `Deno.env.get(name)` es `undefined`).

Por tanto **no puedo verificar un valor exacto para ninguna de las cuatro**. Lo que sí verifico
es dónde se *leen* y que faltan por configurar.

## Valores solicitados

| Variable | Valor verificado | Dónde se referencia (lectura) |
|---|---|---|
| `KOMMO_PIPELINE_ID` | **No definido** (no está en secrets/config/BD) | `supabase/functions/kommo-inbound/index.ts:33`, `supabase/functions/_shared/envio-cola.ts:115`, `supabase/functions/_shared/contrato-lead.ts:102` |
| `KOMMO_STAGE_DATOS_CLIENTE_ID` | **No definido** | `supabase/functions/kommo-inbound/index.ts:34` |
| `KOMMO_STAGE_ACEPTADO_ID` | **No definido** | `supabase/functions/_shared/envio-cola.ts:113` |
| `KOMMO_STAGE_ENTREGADO_ID` | **No definido** | `supabase/functions/_shared/envio-cola.ts:114` |

## Evidencia

1. **Secrets del proyecto** (consultados vía gestor de secrets). Lista completa de los existentes,
   filtrando solo los nombres de Kommo (no valores):
   - `KOMMO_ACCESS_TOKEN`
   - `KOMMO_SUBDOMAIN`
   - `KOMMO_TEST_FIELD_ID`
   - `KOMMO_TEST_LEAD_ID`
   
   Ninguno de los cuatro IDs del pipeline/etapas aparece. (Otros: `GOOGLE_DRIVE_API_KEY`,
   `LOVABLE_API_KEY`.)

2. **`.env` del proyecto**: sin coincidencias para las cuatro variables.
3. **`supabase/config.toml`**: sin coincidencias.
4. **`app_internal_config`** (BD, tabla de configuración interna): solo contiene la fila
   `kommo_cron_token`. No hay fila para pipeline ni etapas.
5. **Logs de `kommo-send-contrato`**: no se encontraron entradas (función sin invocaciones
   recientes o logs rotados), por lo que no hay evidencia de runtime adicional.

## Consecuencia funcional (solo lectura, no se cambia nada)

- En `envio-cola.ts:112-118`, cuando el ID de etapa correspondiente es `null`, el flujo
  registra el aviso `"Etapa omitida: configure KOMMO_STAGE_ACEPTADO_ID /
  KOMMO_STAGE_ENTREGADO_ID para mover el lead automáticamente."` y **no mueve el lead** a la
  etapa de Kommo (la subida del PDF y el adjunto igualmente proceden si hay token).
- En `kommo-inbound/index.ts:35`, si `pipelineId` o `stageDatosCliente` son `null`, el webhook
  responde `{ accepted: false, config_missing: true }` y **no encola** eventos inbound.

## Origen de los IDs en el flujo (para cuando se configuren)

Los IDs de pipeline y etapas provienen de la configuración de la cuenta Kommo (pipeline y
estatus). No están materializados en el repositorio; deben obtenerse del panel de Kommo y
cargarse como secrets del proyecto (Project Settings → Secrets) para que las Edge Functions
los lean vía `Deno.env.get`.

## Nota

Esta inspección no confirma ni niega que en algún momento los IDs hayan estado definidos y
luego retirados: solo reporta el estado **actual** (que es nulo para las cuatro variables).
Si se desea, puedo (en un plan aparte, con su aprobación) preparar los pasos para definir
estos cuatro secrets una vez se aporten los IDs desde Kommo.
