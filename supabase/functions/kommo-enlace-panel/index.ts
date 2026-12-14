// Solo lectura: devuelve la dirección base de la cuenta Kommo para enlazar Leads desde paneles administrativos.
// No llama a Kommo, no lee ni expone el token, no escribe nada.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { logBoot } from '../_shared/build-info.ts';

const json = (status: number, payload: unknown) => new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  logBoot('kommo-enlace-panel');
  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: u } = await userClient.auth.getUser();
  if (!u?.user) return json(401, { ok: false, code: 'no_autenticado' });
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: esAdmin } = await db.rpc('has_role', { _user_id: u.user.id, _role: 'admin' });
  if (esAdmin !== true) return json(403, { ok: false, code: 'no_autorizado' });
  const sub = (Deno.env.get('KOMMO_SUBDOMAIN') ?? '').trim();
  if (!/^[a-z0-9-]+$/i.test(sub)) return json(200, { ok: true, base: null });
  return json(200, { ok: true, base: `https://${sub}.kommo.com` });
});
