import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.23.8';
import { getKommoConfig } from '../_shared/kommo.ts';
import { loadContratoContext, resolveLeadForContrato } from '../_shared/contrato-lead.ts';

const BodySchema = z.object({
  numero_contrato: z.string().trim().min(1).max(64),
});

function json(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: authHeader } } });
  const { data: userData } = await userClient.auth.getUser();
  if (!userData?.user) return json(401, { success: false, message: 'No autenticado.' });

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { success: false, message: 'Body inválido.' }); }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return json(400, { success: false, message: parsed.error.issues[0]?.message ?? 'Datos inválidos.' });
  }

  const admin = createClient(SUPABASE_URL, SERVICE);

  try {
    const cfg = getKommoConfig();
    const ctx = await loadContratoContext(admin, parsed.data.numero_contrato);
    const { contactId, leadId, created } = await resolveLeadForContrato(admin, cfg, ctx);
    return json(200, { success: true, contact_id: contactId, lead_id: leadId, created });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Error desconocido';
    console.error('kommo-sync-lead:', message);
    return json(200, { success: false, message });
  }
});
