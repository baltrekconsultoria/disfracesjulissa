// Comercial V3 — captura automática tras devoluciones nuevas. APAGADA por defecto.
// QA exige outbox+contacto exactos; operativo exige modo+corte expresos. Sin cron incluido.
// Lovable no escribe WhatsApp: solo puede lanzar el Salesbot 209417 una vez por solicitud.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cronAutorizado } from '../_shared/automatico-inbound.ts';
import { isAdminRequest } from '../_shared/authorize.ts';
import { customFieldByCode, getContact, getKommoConfig, getLeadWithContacts, KommoError } from '../_shared/kommo.ts';
import { logBoot } from '../_shared/build-info.ts';
import { authenticateCronRequest } from '../_shared/cron-auth.ts';
import { CUMPLE_BOT_ID, evaluarRespuesta, lanzarSalesbot, lanzamientoInciertoPorEstado, prepararCamposLead, snapshotLead, verificarPlantillaCumpleanos, type SolicitudRow } from '../_shared/cumpleanos-captura.ts';
import { alcanceDevolucionVigente, CLAVE_CUMPLE_AUTO, CLAVE_CUMPLE_SCHEDULER, destinatarioCoincide, mensajeriaLocalVigente, parseCumpleAuto, schedulerCumpleHabilitado, type ControlCumpleAuto } from '../_shared/cumpleanos-auto.ts';

logBoot('kommo-cumpleanos-auto');
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const SEL = 'id,cliente_id,kommo_contact_id,kommo_lead_id,estado,vence_at,bot_iniciado_at,outbox_id';
const norm = (d: any): SolicitudRow => ({ ...d, kommo_contact_id: Number(d.kommo_contact_id), kommo_lead_id: Number(d.kommo_lead_id) });
type ControlActivo = Extract<ControlCumpleAuto, { activo: true }>;

export async function handleKommoCumpleanosAuto(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'metodo' });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const interno = authenticateCronRequest(req) === null || await cronAutorizado(db, req.headers.get('x-cron-token') ?? '');
  if (!interno && !(await isAdminRequest(req))) return json(401, { ok: false, code: 'no_autorizado' });
  const cfgRow = await db.from('app_internal_config').select('value').eq('key', CLAVE_CUMPLE_AUTO).maybeSingle();
  if (cfgRow.error) return json(503, { ok: false, code: 'configuracion_no_disponible' });
  const controlOriginal = cfgRow.data?.value ?? null;
  const controlCrudo = typeof controlOriginal === 'string' ? controlOriginal : JSON.stringify(controlOriginal);
  const c = parseCumpleAuto(controlOriginal);
  if (!c.activo) return json(200, { ok: true, activo: false, motivo: c.motivo });
  let schedulerCrudo: string | null = null;
  if (interno) {
    const schedulerRow = await db.from('app_internal_config').select('value').eq('key', CLAVE_CUMPLE_SCHEDULER).maybeSingle();
    if (schedulerRow.error) return json(503, { ok: false, code: 'programacion_no_disponible' });
    const schedulerOriginal = schedulerRow.data?.value ?? null;
    schedulerCrudo = typeof schedulerOriginal === 'string' ? schedulerOriginal : JSON.stringify(schedulerOriginal);
    if (!schedulerCumpleHabilitado(schedulerOriginal)) return json(200, { ok: true, activo: true, programacion: 'apagada', procesado: false });
  }

  const actor = c.actorId;
  const tr = async (id: string, desde: string[], hacia: string, resultado: Record<string, unknown>, extra: { respuesta?: string | null; dia?: number | null; mes?: number | null } = {}) => {
    const { data, error } = await db.rpc('cumpleanos_solicitud_transicion', { p_id: id, p_desde: desde, p_hacia: hacia, p_actor: actor, p_resultado: resultado, p_respuesta: extra.respuesta ?? null, p_dia: extra.dia ?? null, p_mes: extra.mes ?? null });
    if (error) throw new Error('transicion_fallida');
    return data as { ok: boolean; code?: string };
  };
  const ficha = async (id: string) => {
    const r = await db.from('clientes').select('kommo_contact_id,telefono,activo').eq('id', id).maybeSingle();
    if (r.error) throw new Error('ficha_no_disponible');
    return r.data;
  };
  const enModo = <T extends { eq: (column: string, value: string) => T }>(query: T, control: ControlActivo): T =>
    control.modo === 'qa' ? query.eq('outbox_id', control.outboxQA) : query;
  const out: Record<string, unknown> = { ok: true, activo: true, modo: c.modo };

  try {
    const cfg = getKommoConfig();

    // 1) Vencimiento: en QA solo la solicitud de la devolución autorizada; nunca relanza.
    let vencidasQuery = db.from('cumpleanos_solicitudes').select('id,estado,outbox_id').eq('origen', 'devolucion')
      .in('estado', ['preparada', 'bot_iniciado']).lte('vence_at', new Date().toISOString()).limit(20);
    vencidasQuery = enModo(vencidasQuery, c);
    const vencidas = await vencidasQuery;
    if (vencidas.error) throw new Error('vencidas_no_disponibles');
    for (const v of vencidas.data ?? []) await tr(v.id, [v.estado], 'vencida', { code: 'vencida', auto: true });
    out.vencidas = vencidas.data?.length ?? 0;

    // 2) Respuestas: lote rotatorio; toda fecha válida queda candidata para revisión administrativa.
    let abiertasQuery = db.from('cumpleanos_solicitudes').select(SEL).eq('origen', 'devolucion').eq('estado', 'bot_iniciado')
      .order('ultima_revision_at', { nullsFirst: true }).order('bot_iniciado_at').limit(20);
    abiertasQuery = enModo(abiertasQuery, c);
    const abiertas = await abiertasQuery;
    if (abiertas.error) throw new Error('respuesta_no_disponible');
    out.respuestas_revisadas = abiertas.data?.length ?? 0;
    const marcarRevision = async (id: string) => {
      const marca = await db.rpc('cumpleanos_marcar_revision', { p_id: id, p_at: new Date().toISOString() });
      if (marca.error || marca.data !== true) throw new Error('revision_no_persistida');
    };
    let erroresRespuesta = 0;
    for (const abierta of abiertas.data ?? []) {
      const s = norm(abierta);
      try {
      const f = await ficha(s.cliente_id);
      const contactoFicha = f?.activo && f.kommo_contact_id ? Number(f.kommo_contact_id) : null;
      const snap1 = snapshotLead(await getLeadWithContacts(cfg, s.kommo_lead_id));
      const ev = evaluarRespuesta(s, snap1, contactoFicha);
      if (ev.ok && ev.tipo === 'omitir') {
        await tr(s.id, ['bot_iniciado'], 'omitida', { code: 'omitir', auto: true }, { respuesta: snap1.respuesta });
        out.respuesta = 'omitida';
      } else if (!ev.ok && ev.terminal) {
        await tr(s.id, ['bot_iniciado'], ev.code === 'vencida' ? 'vencida' : 'rechazada', { code: ev.code, auto: true }, { respuesta: snap1.respuesta });
        out.respuesta = ev.code;
      } else if (ev.ok && ev.tipo === 'fecha') {
        await tr(s.id, ['bot_iniciado'], 'respuesta_candidata', { candidata_at: new Date().toISOString(), auto: true }, { respuesta: snap1.respuesta, dia: ev.dia, mes: ev.mes });
        out.respuesta = 'candidata_revision_admin';
      } else {
        out.respuesta = ev.ok ? 'desconocido' : ev.code;
        await marcarRevision(s.id);
      }
      } catch (e) {
        // Fallo aislado: no cambia el estado; rota la fila y continúa. Si no se puede rotar, cierra fail-closed.
        erroresRespuesta++;
        console.error(JSON.stringify({ evt: 'kommo_cumpleanos_respuesta_error', solicitud: s.id, code: e instanceof KommoError ? e.status : 'interno' }));
        await marcarRevision(s.id);
      }
    }
    out.errores_respuesta = erroresRespuesta;

    // 3) Nueva solicitud: SQL aplica corte, alcance exacto y elegibilidad antes del límite.
    const candidata = await db.rpc('cumpleanos_devolucion_siguiente', {
      p_inicio: c.inicioAt,
      p_outbox: c.modo === 'qa' ? c.outboxQA : null,
    }).maybeSingle();
    if (candidata.error) throw new Error('seleccion_devolucion_fallida');
    const o = candidata.data as { id: string; numero_contrato: string; kommo_lead_id: number; recepcion_final_at: string } | null;
    if (!o) {
      out.nueva = 'sin_devolucion_elegible';
      return json(200, out);
    }

    const contrato = await db.from('contratos').select('cliente_id').eq('numero_contrato', o.numero_contrato).maybeSingle();
    if (contrato.error) throw new Error('contrato_no_disponible');
    const f0 = contrato.data ? await ficha(contrato.data.cliente_id) : null;
    const contactoFicha = f0?.activo && f0.kommo_contact_id ? Number(f0.kommo_contact_id) : null;
    if (!contactoFicha || (c.modo === 'qa' && contactoFicha !== c.contactoQA)) {
      out.nueva = 'contacto_qa_no_coincide';
      return json(200, out);
    }

    const mensajeriaDisponible = async () => mensajeriaLocalVigente(c) && (c.mensajeria.tipo === 'ventana_qa'
      || verificarPlantillaCumpleanos(cfg, c.mensajeria.plantillaId));
    if (!await mensajeriaDisponible()) {
      out.nueva = 'mensajeria_no_vigente';
      return json(200, out);
    }
    const { data: cr, error } = await db.rpc('cumpleanos_solicitud_desde_devolucion', { p_outbox: o.id, p_actor: actor, p_vigencia_horas: c.vigenciaHoras });
    if (error || !cr?.ok) {
      out.nueva = error ? 'creacion_fallida' : cr?.code;
      return json(200, out);
    }
    const id = cr.id as string, lead = Number(cr.kommo_lead_id), contacto = Number(cr.kommo_contact_id);
    const alcanceActual = async () => {
      const actual = await db.from('app_internal_config').select('value').eq('key', CLAVE_CUMPLE_AUTO).maybeSingle();
      // Una sola configuración fresca: cualquier cambio de modo, alcance o mensajería cancela la ejecución.
      return !actual.error && JSON.stringify(parseCumpleAuto(actual.data?.value ?? null)) === JSON.stringify(c)
        && contacto === contactoFicha && alcanceDevolucionVigente(actual.data?.value ?? null, {
        contacto, recepcionAt: o.recepcion_final_at, outboxId: o.id,
      });
    };
    const puedeLanzar = async () => (await alcanceActual()) && mensajeriaDisponible();
    const cancelarPorAlcance = async (desde: string[]) => {
      await tr(id, desde, 'cancelada', { code: 'alcance_revocado', auto: true });
      out.nueva = 'alcance_revocado';
    };

    const lead0 = snapshotLead(await getLeadWithContacts(cfg, lead));
    if (lead0.contactoPrincipal !== contacto) {
      await tr(id, ['preparada'], 'rechazada', { code: 'identidad_inconsistente', auto: true });
      out.nueva = 'identidad_inconsistente';
      return json(200, out);
    }
    const telKommo = customFieldByCode(await getContact(cfg, contacto), 'PHONE');
    if (!destinatarioCoincide(f0?.telefono, telKommo)) {
      await tr(id, ['preparada'], 'rechazada', { code: 'telefono_no_coincide', auto: true });
      out.nueva = 'telefono_no_coincide';
      return json(200, out);
    }
    if (!await puedeLanzar()) { await cancelarPorAlcance(['preparada']); return json(200, out); }

    try { await prepararCamposLead(cfg, lead, id); } catch {
      await tr(id, ['preparada'], 'cancelada', { code: 'preparacion_fallida', auto: true });
      out.nueva = 'preparacion_fallida';
      return json(200, out);
    }
    const snap = snapshotLead(await getLeadWithContacts(cfg, lead));
    if (snap.solicitud !== id || snap.respuesta !== null || snap.acuse !== null || snap.contactoPrincipal !== contacto) {
      await tr(id, ['preparada'], 'cancelada', { code: 'preparacion_no_verificada', auto: true });
      out.nueva = 'preparacion_no_verificada';
      return json(200, out);
    }
    if (!await puedeLanzar()) { await cancelarPorAlcance(['preparada']); return json(200, out); }

    // Última operación local: revalida control+scheduler, número, consentimiento, BAJA y OMITIR,
    // y reserva bot_iniciado en la misma transacción. Después solo puede ocurrir el único POST.
    const { data: fence, error: fenceError } = await db.rpc('cumpleanos_solicitud_autorizar_bot', {
      p_id: id, p_actor: actor, p_telefono_verificado: telKommo, p_control: controlCrudo, p_scheduler: schedulerCrudo,
    });
    if (fenceError) throw new Error('autorizacion_fallida');
    if (!fence?.ok) {
      out.nueva = fence?.code ?? 'autorizacion_no_disponible';
      return json(200, out);
    }
    let status: number;
    try {
      status = await lanzarSalesbot(cfg, CUMPLE_BOT_ID, lead);
    } catch (e) {
      const incierto = e instanceof KommoError && (e.uncertain || lanzamientoInciertoPorEstado(e.status));
      await tr(id, ['bot_iniciado'], incierto ? 'bot_iniciado' : 'rechazada', {
        lanzamiento: { error: incierto ? 'incierto' : (e instanceof KommoError ? e.status : 0) },
        ...(incierto ? {} : { code: 'lanzamiento_fallido' }),
      });
      out.nueva = incierto ? 'lanzamiento_incierto' : 'lanzamiento_fallido';
      return json(200, out);
    }
    // El POST ya fue aceptado: un fallo local jamás se reclasifica como rechazo remoto.
    // El fence bot_iniciado se conserva para leer la respuesta y auditar la persistencia pendiente.
    await tr(id, ['bot_iniciado'], 'bot_iniciado', { lanzamiento: { status, at: new Date().toISOString() } });
    out.nueva = 'bot_lanzado';
    return json(200, out);
  } catch (e) {
    console.error(JSON.stringify({ evt: 'kommo_cumpleanos_auto_error', code: e instanceof Error ? e.message : 'desconocido' }));
    return json(500, { ok: false, code: e instanceof KommoError ? 'kommo' : 'interno', parcial: out });
  }
}

if (Deno.env.get('EDGE_FUNCTION_TEST') !== '1') Deno.serve(handleKommoCumpleanosAuto);
