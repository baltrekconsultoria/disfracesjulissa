// Reprocesador automático de la cola de envíos a Kommo (cron cada 15 minutos).
// Autenticación: token interno guardado en public.app_internal_config (cabecera x-cron-token),
// o un usuario autenticado con permiso de escritura en alquileres (reintento manual masivo).
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { logBoot, isDiagnostic, diagnosticResponse } from '../_shared/build-info.ts';

const BUILD = logBoot('kommo-retry-queue');
import { createClient } from 'npm:@supabase/supabase-js@2';
import { authorize, isAdminRequest } from '../_shared/authorize.ts';
import { envíosPendientes, procesarLote, rescatarColgados } from '../_shared/envio-cola.ts';

const MAX_POR_PASADA = 10;

function json(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function adminClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

async function tokenValido(token: string): Promise<boolean> {
  if (!token) return false;
  const admin = adminClient();
  const { data } = await admin
    .from('app_internal_config')
    .select('value')
    .eq('key', 'kommo_cron_token')
    .maybeSingle();
  const esperado = (data as any)?.value;
  return Boolean(esperado) && esperado === token;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (isDiagnostic(req)) return await diagnosticResponse(req, BUILD, corsHeaders, isAdminRequest);
  if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });

  const cronToken = req.headers.get('x-cron-token') ?? '';
  let admin: any = null;

  if (cronToken) {
    if (!(await tokenValido(cronToken))) return json(401, { success: false, message: 'Token de tarea inválido.' });
    admin = adminClient();
  } else {
    const auth = await authorize(req, 'alquileres', 'write');
    if (!auth.ok || !auth.admin) return json(auth.status, { success: false, message: auth.message });
    admin = auth.admin;
  }

  try {
    const rescatados = await rescatarColgados(admin);
    const ids = await envíosPendientes(admin, MAX_POR_PASADA);
    const resultados = await procesarLote(admin, ids);
    return json(200, {
      success: resultados.every((r) => r.ok),
      rescatados,
      procesados: resultados.length,
      resultados,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Error desconocido';
    console.error('kommo-retry-queue:', message);
    return json(200, { success: false, message });
  }
});
