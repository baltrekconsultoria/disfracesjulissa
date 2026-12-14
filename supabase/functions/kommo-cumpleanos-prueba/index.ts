// Comercial V3 — mecanismo TEMPORAL de prueba controlada (solo administradores).
// Sin cron, sin disparadores: cada paso lo inicia un administrador. Lovable no envía WhatsApp;
// solo lanza el Salesbot autorizado sobre el Lead de prueba tras confirmar destinatario.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.25.76';
import { customFieldByCode, getContact, getKommoConfig, getLeadWithContacts, KommoError } from '../_shared/kommo.ts';
import { logBoot } from '../_shared/build-info.ts';
import {
  CUMPLE_BOT_ID, evaluarRespuesta, lanzarSalesbot, parsearRespuestaCumpleanos, prepararCamposLead,
  snapshotLead, telefonoEnmascarado, type SolicitudRow,
} from './captura.ts';

const uuid = z.string().uuid();
const Body = z.discriminatedUnion('accion', [
  z.object({ accion: z.literal('preparar'), cliente_id: uuid, lead_id: z.number().int().positive(), numero_contrato: z.string().trim().min(1).max(20).optional(), vigencia_horas: z.number().int().min(1).max(168).default(48) }),
  z.object({ accion: z.literal('ejecutar'), solicitud_id: uuid, confirmo_destinatario: z.literal(true), lead_id_confirmado: z.number().int().positive(), telefono_ultimos3: z.string().regex(/^\d{3}$/) }),
  z.object({ accion: z.literal('consultar'), solicitud_id: uuid }),
  z.object({ accion: z.literal('confirmar'), solicitud_id: uuid, dia: z.number().int().min(1).max(31), mes: z.number().int().min(1).max(12) }),
  z.object({ accion: z.literal('cancelar'), solicitud_id: uuid }),
]);

const json = (status: number, payload: unknown) => new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  logBoot('kommo-cumpleanos-prueba');
  if (req.method !== 'POST') return json(405, { ok: false, code: 'metodo' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: u } = await userClient.auth.getUser();
  if (!u?.user) return json(401, { ok: false, code: 'no_autenticado' });
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: esAdmin } = await db.rpc('has_role', { _user_id: u.user.id, _role: 'admin' });
  if (esAdmin !== true) return json(403, { ok: false, code: 'no_autorizado' });
  const actor = u.user.id;

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { ok: false, code: 'json_invalido' }); }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json(400, { ok: false, code: 'datos_invalidos', errores: parsed.error.flatten().fieldErrors });
  const b = parsed.data;

  const transicion = async (id: string, desde: string[], hacia: string, resultado: Record<string, unknown>, extra: { respuesta?: string | null; dia?: number | null; mes?: number | null } = {}) => {
    const { data, error } = await db.rpc('cumpleanos_solicitud_transicion', { p_id: id, p_desde: desde, p_hacia: hacia, p_actor: actor, p_resultado: resultado, p_respuesta: extra.respuesta ?? null, p_dia: extra.dia ?? null, p_mes: extra.mes ?? null });
    if (error) throw new Error('transicion_fallida');
    return data as { ok: boolean; code?: string };
  };
  const cargar = async (id: string): Promise<SolicitudRow | null> => {
    const { data } = await db.from('cumpleanos_solicitudes').select('id,cliente_id,kommo_contact_id,kommo_lead_id,estado,vence_at,bot_iniciado_at,origen').eq('id', id).maybeSingle();
    return data ? { ...data, kommo_contact_id: Number(data.kommo_contact_id), kommo_lead_id: Number(data.kommo_lead_id) } as SolicitudRow : null;
  };
  const contactoCliente = async (clienteId: string): Promise<number | null> => {
    const { data } = await db.from('clientes').select('kommo_contact_id,activo').eq('id', clienteId).maybeSingle();
    return data?.activo && data.kommo_contact_id ? Number(data.kommo_contact_id) : null;
  };

  try {
    const cfg = getKommoConfig();

    if (b.accion === 'preparar') {
      const contacto = await contactoCliente(b.cliente_id);
      if (!contacto) return json(409, { ok: false, code: 'cliente_sin_contacto_kommo' });
      const snap0 = snapshotLead(await getLeadWithContacts(cfg, b.lead_id));
      if (snap0.contactoPrincipal !== contacto) return json(409, { ok: false, code: 'identidad_inconsistente', detalle: snap0.contactoMotivo });
      const { data: creada, error } = await db.rpc('cumpleanos_solicitud_crear', { p_cliente: b.cliente_id, p_contacto: contacto, p_lead: b.lead_id, p_contrato: b.numero_contrato ?? null, p_actor: actor, p_vigencia_horas: b.vigencia_horas });
      if (error) return json(409, { ok: false, code: error.code === '23505' ? 'solicitud_abierta' : 'creacion_fallida' });
      if (!creada?.ok) return json(409, creada);
      const id = creada.id as string;
      try { await prepararCamposLead(cfg, b.lead_id, id); } catch (e) {
        await transicion(id, ['preparada'], 'cancelada', { code: 'preparacion_fallida' });
        throw e;
      }
      const snap = snapshotLead(await getLeadWithContacts(cfg, b.lead_id));
      if (snap.solicitud !== id || snap.respuesta !== null || snap.acuse !== null || snap.contactoPrincipal !== contacto) {
        await transicion(id, ['preparada'], 'cancelada', { code: 'preparacion_no_verificada' });
        return json(409, { ok: false, code: 'preparacion_no_verificada' });
      }
      const tel = telefonoEnmascarado(await getContact(cfg, contacto));
      return json(200, { ok: true, solicitud_id: id, lead_id: b.lead_id, telefono: tel, verificado: true });
    }

    const s = await cargar(b.solicitud_id);
    if (!s) return json(404, { ok: false, code: 'no_encontrada' });

    if (b.accion === 'cancelar') {
      return json(200, await transicion(s.id, ['preparada', 'bot_iniciado', 'respuesta_candidata'], 'cancelada', { code: 'cancelada_admin' }));
    }

    if (b.accion === 'ejecutar') {
      if (s.origen !== 'prueba') return json(409, { ok: false, code: 'origen_no_manual' });
      if (s.estado !== 'preparada') return json(409, { ok: false, code: 'estado_cambiado', estado: s.estado });
      if (b.lead_id_confirmado !== s.kommo_lead_id) return json(409, { ok: false, code: 'lead_no_coincide' });
      const snap = snapshotLead(await getLeadWithContacts(cfg, s.kommo_lead_id));
      if (snap.solicitud !== s.id || snap.respuesta !== null || snap.acuse !== null) return json(409, { ok: false, code: 'uuid_incorrecto' });
      if (snap.contactoPrincipal !== s.kommo_contact_id || (await contactoCliente(s.cliente_id)) !== s.kommo_contact_id) return json(409, { ok: false, code: 'identidad_inconsistente' });
      const contactoRemoto = await getContact(cfg, s.kommo_contact_id);
      const telCompleto = customFieldByCode(contactoRemoto, 'PHONE');
      const tel = telefonoEnmascarado(contactoRemoto);
      if (!tel || tel.slice(-3) !== b.telefono_ultimos3) return json(409, { ok: false, code: 'telefono_no_coincide' });
      const { data: fence, error: fenceError } = await db.rpc('cumpleanos_solicitud_autorizar_bot', {
        p_id: s.id, p_actor: actor, p_telefono_verificado: telCompleto, p_control: null, p_scheduler: null,
      });
      if (fenceError) return json(503, { ok: false, code: 'autorizacion_no_disponible' });
      if (!fence?.ok) return json(409, fence);
      try {
        const status = await lanzarSalesbot(cfg, CUMPLE_BOT_ID, s.kommo_lead_id);
        await transicion(s.id, ['bot_iniciado'], 'bot_iniciado', { lanzamiento: { status, at: new Date().toISOString() } });
        return json(200, { ok: true, code: 'bot_lanzado', status });
      } catch (e) {
        const incierto = e instanceof KommoError && e.uncertain;
        await transicion(s.id, ['bot_iniciado'], incierto ? 'bot_iniciado' : 'rechazada', { lanzamiento: { error: incierto ? 'incierto' : (e as KommoError).status ?? 0 }, ...(incierto ? {} : { code: 'lanzamiento_fallido' }) });
        return json(502, { ok: false, code: incierto ? 'lanzamiento_incierto' : 'lanzamiento_fallido' });
      }
    }

    if (b.accion === 'consultar') {
      const snap = snapshotLead(await getLeadWithContacts(cfg, s.kommo_lead_id));
      const vista = { estado: s.estado, uuid_lead: snap.solicitud === s.id, acuse: snap.acuse === s.id, respuesta: snap.respuesta, interpretacion: parsearRespuestaCumpleanos(snap.respuesta) };
      if (s.estado !== 'bot_iniciado') return json(200, { ok: true, ...vista });
      const ev = evaluarRespuesta(s, snap, await contactoCliente(s.cliente_id));
      if (ev.ok && ev.tipo === 'fecha') {
        const r = await transicion(s.id, ['bot_iniciado'], 'respuesta_candidata', { candidata_at: new Date().toISOString() }, { respuesta: snap.respuesta, dia: ev.dia, mes: ev.mes });
        return json(200, { ok: r.ok, ...vista, estado: r.ok ? 'respuesta_candidata' : s.estado, dia: ev.dia, mes: ev.mes });
      }
      if (ev.ok && ev.tipo === 'omitir') {
        await transicion(s.id, ['bot_iniciado'], 'omitida', { code: 'omitir' }, { respuesta: snap.respuesta });
        return json(200, { ok: true, ...vista, estado: 'omitida' });
      }
      if (!ev.ok && ev.terminal) {
        const hacia = ev.code === 'vencida' ? 'vencida' : 'rechazada';
        await transicion(s.id, ['bot_iniciado'], hacia, { code: ev.code }, { respuesta: snap.respuesta });
        return json(200, { ok: false, ...vista, estado: hacia, code: ev.code });
      }
      return json(200, { ok: false, ...vista, code: ev.ok ? 'desconocido' : ev.code });
    }

    // confirmar: revalida en Kommo y consume atómicamente.
    if (s.estado !== 'respuesta_candidata') return json(409, { ok: false, code: 'estado_cambiado', estado: s.estado });
    const snap = snapshotLead(await getLeadWithContacts(cfg, s.kommo_lead_id));
    const p = parsearRespuestaCumpleanos(snap.respuesta);
    if (snap.solicitud !== s.id || snap.acuse !== s.id) return json(409, { ok: false, code: 'uuid_incorrecto' });
    if (snap.contactoPrincipal !== s.kommo_contact_id) return json(409, { ok: false, code: 'identidad_inconsistente' });
    if (p.tipo !== 'fecha' || p.dia !== b.dia || p.mes !== b.mes) return json(409, { ok: false, code: 'fecha_no_coincide' });
    const { data: r, error } = await db.rpc('cumpleanos_solicitud_consumir', { p_id: s.id, p_actor: actor, p_dia: b.dia, p_mes: b.mes });
    if (error) return json(500, { ok: false, code: 'consumo_fallido' });
    return json(r?.ok ? 200 : 409, r);
  } catch (e) {
    if (e instanceof KommoError) return json(502, { ok: false, code: 'kommo', status: e.status, mensaje: e.message });
    console.error(JSON.stringify({ evt: 'error', fn: 'kommo-cumpleanos-prueba' }));
    return json(500, { ok: false, code: 'interno' });
  }
});
