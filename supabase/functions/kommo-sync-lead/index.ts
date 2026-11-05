import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { logBoot, isDiagnostic, diagnosticResponse } from '../_shared/build-info.ts';

const BUILD = logBoot('kommo-sync-lead');
import { z } from 'npm:zod@3.25.76';
import { getKommoConfig } from '../_shared/kommo.ts';
import { loadContratoContext, resolveLeadForContrato } from '../_shared/contrato-lead.ts';
import { authorize, isAdminRequest } from '../_shared/authorize.ts';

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
  if (isDiagnostic(req)) return await diagnosticResponse(req, BUILD, corsHeaders, isAdminRequest);
  if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });

  const auth = await authorize(req, 'alquileres', 'write');
  if (!auth.ok || !auth.admin) return json(auth.status, { success: false, message: auth.message });
  const admin = auth.admin;

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { success: false, message: 'Body inválido.' }); }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return json(400, { success: false, message: parsed.error.issues[0]?.message ?? 'Datos inválidos.' });
  }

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
