// Webhook público de Kommo (INERTE hasta aplicar la migración F2.1 y configurar Secrets).
// Solo encola eventos; nunca consulta Kommo ni crea reservas dentro del request.
//
// Contrato HTTP (ver _shared/inbound.ts → respuestaWebhook):
//   token inválido / ausente ......... 401  (NO persiste nada)
//   configuración incompleta ......... 503  (NO persiste nada)
//   cuerpo ilegible .................. 400  (NO persiste nada)
//   evento válido encolado ........... 200  { accepted:true, ignored:false }
//   evento de otro pipeline/stage .... 200  { accepted:true, ignored:true }
//   fallo real de persistencia ....... 500  { accepted:false, error:'persist_error' }
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { parseKommoWebhook } from '../_shared/kommo-webhook.ts';
import { respuestaWebhook, sanitizarError, type MotivoIgnorado } from '../_shared/inbound.ts';

function responder(outcome: Parameters<typeof respuestaWebhook>[0], extra: Record<string, unknown> = {}) {
  const r = respuestaWebhook(outcome, extra);
  return new Response(JSON.stringify(r.body), {
    status: r.status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function envNumber(name: string): number | null {
  const raw = Deno.env.get(name);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return responder('bad_request');

  // 1. Autenticación por secreto compartido. Nunca se registra el token.
  const secret = Deno.env.get('KOMMO_WEBHOOK_SECRET');
  let token: string | null = null;
  try { token = new URL(req.url).searchParams.get('token'); } catch { token = null; }
  if (!secret || !token || token !== secret) {
    console.warn(JSON.stringify({ evt: 'kommo_inbound_rechazo', motivo: 'token_invalido' }));
    return responder('unauthorized');
  }

  // 2. Configuración. Sin pipeline/stage no se puede clasificar: fail-closed, sin BD.
  const pipelineId = envNumber('KOMMO_PIPELINE_ID');
  const stageDatosCliente = envNumber('KOMMO_STAGE_DATOS_CLIENTE_ID');
  if (!pipelineId || !stageDatosCliente) {
    console.error(JSON.stringify({ evt: 'kommo_inbound_config_missing', pipeline: !!pipelineId, stage: !!stageDatosCliente }));
    return responder('config_missing');
  }

  // 3. Cuerpo x-www-form-urlencoded (formato oficial de Kommo).
  let pairs: [string, string][] = [];
  try {
    const raw = await req.text();
    pairs = [...new URLSearchParams(raw).entries()];
  } catch {
    return responder('bad_request');
  }

  const eventos = parseKommoWebhook(pairs);
  if (!eventos.length) return responder('accepted', { encolados: 0, ignorados: 0 });

  // 4. Clasificación: válidos vs. ignorados (se persisten ambos, con motivo sanitizado).
  const filas = eventos.map((e) => {
    let motivo: MotivoIgnorado | null = null;
    if (e.pipelineId !== pipelineId) motivo = 'pipeline_distinto';
    else if (e.statusId !== stageDatosCliente) motivo = 'stage_distinto';
    return {
      dedupe_key: e.dedupeKey,
      kommo_lead_id: e.leadId,
      pipeline_id: e.pipelineId,
      status_id: e.statusId,
      old_status_id: e.oldStatusId,
      account_id: e.accountId,
      last_modified: e.lastModified,
      estado: motivo ? 'ignorado' : 'pendiente',
      motivo_ignorado: motivo,
      reintentable: !motivo,
      payload: {
        lead_id: e.leadId,
        pipeline_id: e.pipelineId,
        status_id: e.statusId,
        old_status_id: e.oldStatusId,
        last_modified: e.lastModified,
      },
    };
  });

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const { error } = await admin
    .from('kommo_eventos_inbound')
    .upsert(filas, { onConflict: 'dedupe_key', ignoreDuplicates: true });

  if (error) {
    // Fallo real de persistencia: nunca se devuelve un falso éxito.
    console.error(JSON.stringify({ evt: 'kommo_inbound_persist_error', detalle: sanitizarError(error.message) }));
    return responder('persist_error');
  }

  const encolados = filas.filter((f) => f.estado === 'pendiente').length;
  const ignorados = filas.length - encolados;
  console.log(JSON.stringify({ evt: 'kommo_inbound_ok', encolados, ignorados }));

  return encolados > 0
    ? responder('accepted', { encolados, ignorados })
    : responder('ignored', { encolados, ignorados });
});
