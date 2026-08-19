// Webhook público de Kommo (INERTE hasta configurar secretos y aplicar la migración).
// Solo encola el evento; nunca consulta Kommo ni crea reservas dentro del request.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { parseKommoWebhook, filterEvents } from '../_shared/kommo-webhook.ts';

function json(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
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
  if (req.method !== 'POST') return json(405, { accepted: false, message: 'Método no permitido.' });

  // Secreto compartido por query param `token`. Nunca se registra en logs.
  const secret = Deno.env.get('KOMMO_WEBHOOK_SECRET');
  let token: string | null = null;
  try { token = new URL(req.url).searchParams.get('token'); } catch { token = null; }
  if (!secret || !token || token !== secret) {
    return json(401, { accepted: false, message: 'No autorizado.' });
  }

  const pipelineId = envNumber('KOMMO_PIPELINE_ID');
  const stageDatosCliente = envNumber('KOMMO_STAGE_DATOS_CLIENTE_ID');
  if (!pipelineId || !stageDatosCliente) {
    return json(200, { accepted: false, config_missing: true });
  }

  // Cuerpo x-www-form-urlencoded (formato oficial de Kommo).
  let pairs: [string, string][] = [];
  try {
    const raw = await req.text();
    pairs = [...new URLSearchParams(raw).entries()];
  } catch {
    return json(200, { accepted: false, message: 'Cuerpo ilegible.' });
  }

  const eventos = filterEvents(parseKommoWebhook(pairs), {
    pipelineId,
    statusId: stageDatosCliente,
  });
  if (!eventos.length) return json(200, { accepted: true, encolados: 0 });

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const filas = eventos.map((e) => ({
    dedupe_key: e.dedupeKey,
    kommo_lead_id: e.leadId,
    pipeline_id: e.pipelineId,
    status_id: e.statusId,
    old_status_id: e.oldStatusId,
    account_id: e.accountId,
    last_modified: e.lastModified,
    estado: 'pendiente',
    payload: {
      lead_id: e.leadId,
      pipeline_id: e.pipelineId,
      status_id: e.statusId,
      old_status_id: e.oldStatusId,
      last_modified: e.lastModified,
    },
  }));

  const { error } = await admin
    .from('kommo_eventos_inbound')
    .upsert(filas, { onConflict: 'dedupe_key', ignoreDuplicates: true });

  if (error) {
    console.error('kommo-inbound: error al encolar:', error.message);
    return json(200, { accepted: false, message: 'No se pudo encolar el evento.' });
  }

  return json(200, { accepted: true, encolados: filas.length });
});
