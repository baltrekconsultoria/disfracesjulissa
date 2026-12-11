// Comercial V5 — procesamiento MANUAL de un único destinatario QA. Sin cron ni disparadores.
// Doble barrera de envío: ENVIO_CAMPANAS_HABILITADO (código) y app_internal_config 'campanas_envio_habilitado'.
// Lovable nunca envía WhatsApp: solo lanza el Salesbot 209475 sobre el contacto; Kommo envía la plantilla.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.25.76';
import { getKommoConfig } from '../_shared/kommo.ts';
import { logBoot } from '../_shared/build-info.ts';
import { lanzarSalesbotCampana, ENVIO_CAMPANAS_HABILITADO, type Destinatario } from '../_shared/campana-kommo.ts';
import { CAMPANA_SALESBOT_ID } from '../_shared/campana-config.ts';
import { interpretarAlcanceQA, procesarUnoManual } from '../_shared/campana-procesar-manual.ts';

const Body = z.object({ campana_id: z.string().uuid(), kommo_contact_id: z.number().int().positive(), confirmo_destinatario: z.literal(true) });
const json = (status: number, payload: unknown) => new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const build = logBoot('kommo-campana-manual');
  if (req.method !== 'POST') return json(405, { ok: false, codigo: 'METODO' });
  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: u } = await userClient.auth.getUser();
  if (!u?.user) return json(401, { ok: false, codigo: 'NO_AUTENTICADO' });
  let raw: unknown; try { raw = await req.json(); } catch { return json(400, { ok: false, codigo: 'JSON_INVALIDO' }); }
  const p = Body.safeParse(raw);
  if (!p.success) return json(400, { ok: false, codigo: 'DATOS_INVALIDOS', errores: p.error.flatten().fieldErrors });
  const { campana_id, kommo_contact_id } = p.data;
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const actor = u.user.id;

  try {
    const r = await procesarUnoManual(campana_id, kommo_contact_id, {
      esAdmin: async () => {
        const [a, s] = await Promise.all([db.rpc('has_role', { _user_id: actor, _role: 'admin' }), db.rpc('is_active_staff', { _user_id: actor })]);
        return a.data === true && s.data === true;
      },
      alcanceQA: async () => {
        const { data, error } = await db.from('app_internal_config').select('value').eq('key', 'campanas_qa_alcance').maybeSingle();
        if (error) throw error;
        return interpretarAlcanceQA(data?.value);
      },
      audiencia: async (c) => {
        const { data: camp, error: e1 } = await db.from('campanas').select('revision').eq('id', c).maybeSingle();
        if (e1 || !camp) throw new Error('campana');
        const { data, error } = await db.from('campana_destinatarios').select('kommo_contact_id,estado').eq('campana_id', c).eq('campana_revision', camp.revision);
        if (error) throw error;
        return (data ?? []).map((f) => ({ kommo_contact_id: f.kommo_contact_id == null ? null : Number(f.kommo_contact_id), estado: f.estado }));
      },
      reclamar: async (c, limite) => {
        const { data, error } = await db.rpc('reclamar_destinatarios_v5', { p_campana: c, p_limite: limite });
        if (error) throw error;
        return (data ?? []).map((d) => ({ id: d.id, claim_token: d.claim_token!, kommo_contact_id: Number(d.kommo_contact_id) }));
      },
      confirmar: async (d) => (await db.rpc('confirmar_antes_de_envio_v5', { p_dest: d.id, p_token: d.claim_token })).data === true,
      lanzar: (d: Destinatario) => lanzarSalesbotCampana(getKommoConfig(), CAMPANA_SALESBOT_ID, d),
      registrar: async (d, c) => {
        await db.rpc('registrar_resultado_v5', { p_dest: d.id, p_token: d.claim_token, p_estado: c.estado, p_detalle: { codigo: c.codigo, no_recibido: c.no_recibido === true, actor, build: build.commit } });
      },
      // Terminal and fenced: an out-of-scope row is never sent nor reclaimed automatically.
      liberar: async (d, motivo) => {
        await db.rpc('registrar_resultado_v5', { p_dest: d.id, p_token: d.claim_token, p_estado: 'error_definitivo', p_detalle: { codigo: motivo, actor } });
      },
    });
    console.log(JSON.stringify({ evt: 'campana_manual', campana_id, codigo: r.codigo, estado: r.estado ?? null, envio_codigo: ENVIO_CAMPANAS_HABILITADO }));
    return json(200, { ok: r.estado === 'solicitud_aceptada', ...r, entrega_verificable: false, build: build.commit });
  } catch (e) {
    console.error(JSON.stringify({ evt: 'campana_manual_error', campana_id, detalle: String((e as Error)?.message ?? e).slice(0, 200) }));
    return json(500, { ok: false, codigo: 'ERROR_INTERNO' });
  }
});
