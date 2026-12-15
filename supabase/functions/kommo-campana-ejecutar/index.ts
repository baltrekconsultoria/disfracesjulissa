// Comercial V5 — ejecución general manual por lotes. Sin cron: el administrador inicia y el servidor
// encadena lotes por sí mismo (no depende del navegador). El envío exige el interruptor privado
// 'campanas_envio_habilitado', comprobado en SQL al ejecutar, reservar y confirmar.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.25.76';
import { cronAutorizado } from '../_shared/automatico-inbound.ts';
import { logBoot } from '../_shared/build-info.ts';
import { CAMPANA_PLANTILLA_ID, CAMPANA_SALESBOT_ID, CAMPANA_SOURCE_ID, CAMPANA_TEXTO_APROBADO } from '../_shared/campana-config.ts';
import { lanzarSalesbotCampana } from '../_shared/campana-kommo.ts';
import { huellaTextoAprobado, verificarContactoCampana, verificarRecursosCampana } from '../_shared/campana-recursos.ts';
import { getKommoConfig } from '../_shared/kommo.ts';
import { procesarLote, type FilaLote } from './lote.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const FN = 'kommo-campana-ejecutar';
const Admin = z.object({ campana_id: z.string().uuid(), revision: z.number().int().positive(), accion: z.enum(['ejecutar', 'reanudar', 'continuar']),
  destinatarios_confirmados: z.number().int().nonnegative(), confirmo: z.literal(true) }).strict();
const Interno = z.object({ campana_id: z.string().uuid(), modo: z.literal('lote') }).strict();
const json = (status: number, payload: unknown) => new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const servicio = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
type Db = ReturnType<typeof servicio>;

/** Verifica que la aprobación vigente corresponde a la plantilla y al texto que Kommo enviará. */
async function plantillaAprobada(db: Db, campana: string): Promise<string | null> {
  const c = await db.from('campanas').select('revision').eq('id', campana).maybeSingle();
  if (c.error || !c.data) return 'CAMPANA_INEXISTENTE';
  const a = await db.from('campana_aprobaciones').select('plantilla_id,plantilla_huella').eq('campana_id', campana).eq('campana_revision', c.data.revision).maybeSingle();
  if (a.error) throw a.error;
  if (!a.data) return 'APROBACION_INVALIDA';
  if (Number(a.data.plantilla_id) !== CAMPANA_PLANTILLA_ID || a.data.plantilla_huella !== await huellaTextoAprobado()) return 'PLANTILLA_APROBACION_DISTINTA';
  return null;
}
async function encadenar(db: Db, campana: string): Promise<boolean> {
  const t = await db.from('app_internal_config').select('value').eq('key', 'kommo_cron_token').maybeSingle();
  if (t.error || typeof t.data?.value !== 'string' || !t.data.value) return false;
  for (let n = 0; n < 3; n++) {
    try {
      const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/${FN}`, { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-cron-token': t.data.value, apikey: Deno.env.get('SUPABASE_ANON_KEY')!, Authorization: `Bearer ${Deno.env.get('SUPABASE_ANON_KEY')}` },
        body: JSON.stringify({ campana_id: campana, modo: 'lote' }) });
      await r.text().catch(() => '');
      if (r.status === 202) return true;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 1000 * (n + 1)));
  }
  return false;
}
async function lote(db: Db, campana: string, build: string): Promise<void> {
  const worker = crypto.randomUUID(); const cfg = getKommoConfig();
  const rpc = async (name: string, args: Record<string, unknown>) => { const { data, error } = await db.rpc(name, args); if (error) throw error; return data; };
  const r = await procesarLote({
    iniciar: () => rpc('iniciar_lote_v5', { p_campana: campana, p_worker: worker, p_ttl: 240 }),
    verificarRecursos: async () => (await plantillaAprobada(db, campana)) ?? await verificarRecursosCampana(cfg),
    reclamar: async () => (await rpc('reclamar_destinatarios_v5', { p_campana: campana, p_limite: 1 }) ?? []) as FilaLote[],
    verificarContacto: (d) => verificarContactoCampana(cfg, Number(d.kommo_contact_id), d.telefono),
    confirmar: async (d) => (await rpc('confirmar_antes_de_envio_v5', { p_dest: d.id, p_token: d.claim_token })) === true,
    lanzar: (d) => lanzarSalesbotCampana(cfg, CAMPANA_SALESBOT_ID, { id: d.id, claim_token: d.claim_token, kommo_contact_id: Number(d.kommo_contact_id) }, { confirmado: true }),
    registrar: async (d, c) => (await rpc('registrar_resultado_v5', { p_dest: d.id, p_token: d.claim_token, p_estado: c.estado, p_detalle: { codigo: c.codigo, no_recibido: c.no_recibido === true, lote: worker, build } })) === true,
    cerrar: (accion, codigo) => rpc('cerrar_lote_v5', { p_campana: campana, p_worker: worker, p_accion: accion, p_codigo: codigo }),
  });
  const encadenado = r.continuar ? await encadenar(db, campana) : false;
  console.log(JSON.stringify({ evt: 'campana_lote', campana_id: campana, lote: worker, codigo: r.codigo, estado: r.estado, aceptadas: r.aceptadas, lanzamientos: r.lanzamientos, pendientes: r.pendientes, continuar: r.continuar, encadenado, build }));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const build = logBoot(FN);
  if (!['GET', 'POST'].includes(req.method)) return json(405, { ok: false, codigo: 'METODO' });
  const db = servicio();
  try {
    const token = req.headers.get('x-cron-token') ?? '';
    if (token) { // continuación interna de lotes
      if (req.method !== 'POST' || !(await cronAutorizado(db, token))) return json(401, { ok: false, codigo: 'NO_AUTORIZADO' });
      const p = Interno.safeParse(await req.json().catch(() => null));
      if (!p.success) return json(400, { ok: false, codigo: 'DATOS_INVALIDOS' });
      const tarea = lote(db, p.data.campana_id, build.commit).catch((e) => console.error(JSON.stringify({ evt: 'campana_lote_error', campana_id: p.data.campana_id, detalle: String((e as Error)?.message ?? e).slice(0, 200) })));
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(tarea); else await tarea;
      return json(202, { ok: true, codigo: 'LOTE_ACEPTADO' });
    }
    const url = Deno.env.get('SUPABASE_URL')!;
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return json(401, { ok: false, codigo: 'NO_AUTENTICADO' });
    const [a, s] = await Promise.all([userClient.rpc('has_role', { _user_id: u.user.id, _role: 'admin' }), userClient.rpc('is_active_staff', { _user_id: u.user.id })]);
    if (a.error || s.error || a.data !== true || s.data !== true) return json(403, { ok: false, codigo: 'NO_ADMIN' });
    if (req.method === 'GET') { // lectura: recursos de Kommo y texto real de la plantilla
      if (new URL(req.url).search) return json(400, { ok: false, codigo: 'DATOS_INVALIDOS' });
      const codigo = await verificarRecursosCampana(getKommoConfig()).catch(() => 'KOMMO_NO_DISPONIBLE');
      return json(200, { ok: codigo === null, codigo: codigo ?? 'RECURSOS_VERIFICADOS', salesbot: CAMPANA_SALESBOT_ID, plantilla: CAMPANA_PLANTILLA_ID, fuente: CAMPANA_SOURCE_ID, texto: CAMPANA_TEXTO_APROBADO, entrega_verificable: false, build: build.commit });
    }
    const p = Admin.safeParse(await req.json().catch(() => null));
    if (!p.success) return json(400, { ok: false, codigo: 'DATOS_INVALIDOS' });
    const { campana_id, revision, accion, destinatarios_confirmados } = p.data;
    const e = await userClient.rpc('estado_ejecucion_campana_v5', { p_id: campana_id });
    if (e.error || !e.data) return json(409, { ok: false, codigo: 'ESTADO_NO_DISPONIBLE' });
    const estado = e.data as { estado: string; revision: number; pendientes: number; envio_habilitado: boolean; bloqueo: string | null };
    if (estado.revision !== revision) return json(409, { ok: false, codigo: 'CAMPANA_CAMBIO' });
    if (!estado.envio_habilitado) return json(409, { ok: false, codigo: 'ENVIO_DESHABILITADO' });
    if (estado.bloqueo) return json(409, { ok: false, codigo: estado.bloqueo });
    const esperado = { ejecutar: ['aprobada', 'programada'], reanudar: ['pausada'], continuar: ['en_ejecucion'] }[accion];
    if (!esperado.includes(estado.estado)) return json(409, { ok: false, codigo: 'ESTADO_NO_PERMITIDO', estado: estado.estado });
    // El administrador confirmó una cantidad concreta: si cambió, debe volver a confirmar.
    if (Number(estado.pendientes) !== destinatarios_confirmados) return json(409, { ok: false, codigo: 'DESTINATARIOS_CAMBIARON', pendientes: Number(estado.pendientes) });
    const recurso = (await plantillaAprobada(db, campana_id)) ?? await verificarRecursosCampana(getKommoConfig()).catch(() => 'KOMMO_NO_DISPONIBLE');
    if (recurso) return json(409, { ok: false, codigo: recurso });
    if (accion !== 'continuar') { // la transición corre con la identidad del administrador y repite todas las comprobaciones
      const t = await userClient.rpc('transicion_campana_v5', { p_id: campana_id, p_revision: revision, p_estado: 'en_ejecucion' });
      if (t.error) return json(409, { ok: false, codigo: /^([A-ZÑ_]+):/.exec(t.error.message)?.[1] ?? 'TRANSICION_RECHAZADA', detalle: t.error.message.slice(0, 200) });
    }
    const trabajador = await encadenar(db, campana_id);
    console.log(JSON.stringify({ evt: 'campana_ejecucion', campana_id, accion, pendientes: Number(estado.pendientes), trabajador, build: build.commit }));
    return json(202, { ok: true, codigo: trabajador ? 'EJECUCION_INICIADA' : 'TRABAJADOR_NO_INICIADO', estado: 'en_ejecucion', pendientes: Number(estado.pendientes), trabajador, entrega_verificable: false, build: build.commit });
  } catch (e) {
    console.error(JSON.stringify({ evt: 'campana_ejecucion_error', detalle: String((e as Error)?.message ?? e).slice(0, 200) }));
    return json(503, { ok: false, codigo: 'NO_DISPONIBLE', build: build.commit });
  }
});
