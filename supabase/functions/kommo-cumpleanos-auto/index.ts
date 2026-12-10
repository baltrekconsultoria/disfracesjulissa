// Comercial V3 — captura automática de cumpleaños tras una devolución confirmada. APAGADA por defecto.
// Sin cron programado. Solo actúa con `kommo_cumpleanos_automatica.habilitado=true`, sobre devoluciones
// posteriores al corte explícito y contactos de la lista QA. Lovable no escribe WhatsApp: solo lanza el Salesbot 209417.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cronAutorizado } from '../_shared/automatico-inbound.ts';
import { isAdminRequest } from '../_shared/authorize.ts';
import { customFieldByCode, getContact, getKommoConfig, getLeadWithContacts, KommoError } from '../_shared/kommo.ts';
import { logBoot } from '../_shared/build-info.ts';
import { CUMPLE_BOT_ID, evaluarRespuesta, lanzarSalesbot, prepararCamposLead, snapshotLead, type SolicitudRow } from '../_shared/cumpleanos-captura.ts';
import { alcanceQAVigente, CLAVE_CUMPLE_AUTO, CODIGOS_DEVOLUCION_OMITIBLE, destinatarioCoincide, parseCumpleAuto, registroAutomaticoPermitido, PROCEDENCIA_MENSAJE_VERIFICABLE } from '../_shared/cumpleanos-auto.ts';

logBoot('kommo-cumpleanos-auto');
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const SEL = 'id,cliente_id,kommo_contact_id,kommo_lead_id,estado,vence_at,bot_iniciado_at';
const norm = (d: any): SolicitudRow => ({ ...d, kommo_contact_id: Number(d.kommo_contact_id), kommo_lead_id: Number(d.kommo_lead_id) });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'metodo' });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const interno = await cronAutorizado(db, req.headers.get('x-cron-token') ?? '');
  if (!interno && !(await isAdminRequest(req))) return json(401, { ok: false, code: 'no_autorizado' });
  const cfgRow = await db.from('app_internal_config').select('value').eq('key', CLAVE_CUMPLE_AUTO).maybeSingle();
  if (cfgRow.error) return json(503, { ok: false, code: 'configuracion_no_disponible' });
  const c = parseCumpleAuto(cfgRow.data?.value ?? null);
  if (!c.activo) return json(200, { ok: true, activo: false, motivo: c.motivo });

  const actor = c.actorId;
  const tr = async (id: string, desde: string[], hacia: string, resultado: Record<string, unknown>, extra: { respuesta?: string | null; dia?: number | null; mes?: number | null } = {}) => {
    const { data, error } = await db.rpc('cumpleanos_solicitud_transicion', { p_id: id, p_desde: desde, p_hacia: hacia, p_actor: actor, p_resultado: resultado, p_respuesta: extra.respuesta ?? null, p_dia: extra.dia ?? null, p_mes: extra.mes ?? null });
    if (error) throw new Error('transicion_fallida');
    return data as { ok: boolean; code?: string };
  };
  const ficha = async (id: string) => (await db.from('clientes').select('kommo_contact_id,telefono,activo').eq('id', id).maybeSingle()).data;
  const out: Record<string, unknown> = { ok: true, activo: true };

  try {
    const cfg = getKommoConfig();

    // 1) Vencimiento: solo solicitudes automáticas abiertas; nunca relanza.
    const vencidas = await db.from('cumpleanos_solicitudes').select('id,estado').eq('origen', 'devolucion').in('estado', ['preparada', 'bot_iniciado']).lte('vence_at', new Date().toISOString()).limit(20);
    for (const v of vencidas.data ?? []) await tr(v.id, [v.estado], 'vencida', { code: 'vencida', auto: true });
    out.vencidas = vencidas.data?.length ?? 0;

    // 2) Respuestas: una solicitud por ejecución.
    const abierta = await db.from('cumpleanos_solicitudes').select(SEL).eq('origen', 'devolucion').eq('estado', 'bot_iniciado').order('bot_iniciado_at').limit(1).maybeSingle();
    if (abierta.data) {
      const s = norm(abierta.data);
      const f = await ficha(s.cliente_id);
      const contactoFicha = f?.activo && f.kommo_contact_id ? Number(f.kommo_contact_id) : null;
      const snap1 = snapshotLead(await getLeadWithContacts(cfg, s.kommo_lead_id));
      const ev = evaluarRespuesta(s, snap1, contactoFicha);
      if (ev.ok && ev.tipo === 'omitir') { await tr(s.id, ['bot_iniciado'], 'omitida', { code: 'omitir', auto: true }, { respuesta: snap1.respuesta }); out.respuesta = 'omitida'; }
      else if (!ev.ok && ev.terminal) { await tr(s.id, ['bot_iniciado'], ev.code === 'vencida' ? 'vencida' : 'rechazada', { code: ev.code, auto: true }, { respuesta: snap1.respuesta }); out.respuesta = ev.code; }
      else if (ev.ok && ev.tipo === 'fecha') {
        const r = await tr(s.id, ['bot_iniciado'], 'respuesta_candidata', { candidata_at: new Date().toISOString(), auto: true }, { respuesta: snap1.respuesta, dia: ev.dia, mes: ev.mes });
        out.respuesta = 'candidata';
        if (r.ok && c.registroAutomatico) {
          const snap2 = snapshotLead(await getLeadWithContacts(cfg, s.kommo_lead_id));
          const telKommo = customFieldByCode(await getContact(cfg, s.kommo_contact_id), 'PHONE');
          const permitido = registroAutomaticoPermitido({ procedenciaVerificada: PROCEDENCIA_MENSAJE_VERIFICABLE, habilitado: true, correlacionOk: snap2.solicitud === s.id && snap2.acuse === s.id, identidadOk: snap2.contactoPrincipal === s.kommo_contact_id && contactoFicha === s.kommo_contact_id, destinatarioOk: destinatarioCoincide(f?.telefono, telKommo), respuesta1: snap1.respuesta, respuesta2: snap2.respuesta });
          if (permitido) {
            const { data: rc } = await db.rpc('cumpleanos_solicitud_consumir', { p_id: s.id, p_actor: actor, p_dia: ev.dia, p_mes: ev.mes });
            out.respuesta = rc?.ok ? 'registrada' : rc?.code ?? 'consumo_fallido';
          } else out.respuesta = 'candidata_revision_admin';
        }
      } else out.respuesta = ev.ok ? 'desconocido' : ev.code;
    }

    // 3) Nuevas solicitudes: una devolución confirmada posterior al corte, de un contacto QA, sin solicitud previa.
    const ya = await db.from('cumpleanos_solicitudes').select('outbox_id').not('outbox_id', 'is', null);
    const usados = new Set((ya.data ?? []).map((x: any) => x.outbox_id));
    const cand = await db.from('kommo_devolucion_outbox').select('id,numero_contrato,kommo_lead_id,recepcion_final_at').eq('estado', 'etapa_confirmada').gte('recepcion_final_at', c.inicioAt).order('recepcion_final_at').limit(50);
    for (const o of cand.data ?? []) {
      if (usados.has(o.id)) continue;
      const ct = await db.from('contratos').select('cliente_id').eq('numero_contrato', o.numero_contrato).maybeSingle();
      const f0 = ct.data ? await ficha(ct.data.cliente_id) : null;
      if (!f0?.kommo_contact_id || !c.contactosQA.includes(Number(f0.kommo_contact_id))) continue; // fuera de QA: ni se toca
      const { data: cr, error } = await db.rpc('cumpleanos_solicitud_desde_devolucion', { p_outbox: o.id, p_actor: actor, p_vigencia_horas: c.vigenciaHoras });
      if (!error && cr && !cr.ok && CODIGOS_DEVOLUCION_OMITIBLE.has(String(cr.code))) { ((out.omitidas ??= []) as unknown[]).push({ outbox: o.id, code: cr.code }); continue; } // no bloquea la cola
      if (error || !cr?.ok) { out.nueva = error ? 'creacion_fallida' : cr?.code; break; }
      const id = cr.id as string, lead = Number(cr.kommo_lead_id), contacto = Number(cr.kommo_contact_id);
      const lead0 = snapshotLead(await getLeadWithContacts(cfg, lead));
      if (lead0.contactoPrincipal !== contacto) { await tr(id, ['preparada'], 'rechazada', { code: 'identidad_inconsistente', auto: true }); out.nueva = 'identidad_inconsistente'; break; }
      const telKommo = customFieldByCode(await getContact(cfg, contacto), 'PHONE');
      if (!destinatarioCoincide(f0.telefono, telKommo)) { await tr(id, ['preparada'], 'rechazada', { code: 'telefono_no_coincide', auto: true }); out.nueva = 'telefono_no_coincide'; break; }
      try { await prepararCamposLead(cfg, lead, id); } catch { await tr(id, ['preparada'], 'cancelada', { code: 'preparacion_fallida', auto: true }); out.nueva = 'preparacion_fallida'; break; }
      const snap = snapshotLead(await getLeadWithContacts(cfg, lead));
      if (snap.solicitud !== id || snap.respuesta !== null || snap.acuse !== null || snap.contactoPrincipal !== contacto) { await tr(id, ['preparada'], 'cancelada', { code: 'preparacion_no_verificada', auto: true }); out.nueva = 'preparacion_no_verificada'; break; }
      // Revalidación del alcance QA justo antes del lanzamiento (el control pudo apagarse o cambiar durante la ejecución).
      const cfg2 = await db.from('app_internal_config').select('value').eq('key', CLAVE_CUMPLE_AUTO).maybeSingle();
      if (cfg2.error || contacto !== Number(f0.kommo_contact_id) || !alcanceQAVigente(cfg2.data?.value ?? null, contacto, o.recepcion_final_at)) { await tr(id, ['preparada'], 'cancelada', { code: 'alcance_qa_revocado', auto: true }); out.nueva = 'alcance_qa_revocado'; break; }
      const fence = await tr(id, ['preparada'], 'bot_iniciado', { autorizacion: { auto: true, at: new Date().toISOString() } });
      if (!fence.ok) { out.nueva = fence.code; break; }
      try {
        const status = await lanzarSalesbot(cfg, CUMPLE_BOT_ID, lead);
        await tr(id, ['bot_iniciado'], 'bot_iniciado', { lanzamiento: { status, at: new Date().toISOString() } });
        out.nueva = 'bot_lanzado';
      } catch (e) {
        const incierto = e instanceof KommoError && e.uncertain; // incierto: queda bot_iniciado y jamás se relanza
        await tr(id, ['bot_iniciado'], incierto ? 'bot_iniciado' : 'rechazada', { lanzamiento: { error: incierto ? 'incierto' : (e as KommoError).status ?? 0 }, ...(incierto ? {} : { code: 'lanzamiento_fallido' }) });
        out.nueva = incierto ? 'lanzamiento_incierto' : 'lanzamiento_fallido';
      }
      break; // como máximo un lanzamiento por ejecución
    }
    return json(200, out);
  } catch (e) {
    console.error(JSON.stringify({ evt: 'kommo_cumpleanos_auto_error', code: e instanceof Error ? e.message : 'desconocido' }));
    return json(500, { ok: false, code: e instanceof KommoError ? 'kommo' : 'interno', parcial: out });
  }
});
