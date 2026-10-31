// Procesador manual (operador/admin) de eventos inbound de Kommo — F2.1.
// No crea alquileres ni toca inventario: solo llena `kommo_prereservas`.
// La conversión a alquiler es un paso posterior y explícito.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { logBoot, isDiagnostic } from '../_shared/build-info.ts';
import { inboundDiagnosticResponse } from './diagnostic.ts';
import { CLAVE_AUTOMATICO, CLAVE_WORKER, CLAVE_ULTIMA, parseAutomatico, elegibleAutomatico, withAutomaticWorker, cronAutorizado, PIPELINE_AUTOMATICO, ETAPA_AUTOMATICA } from '../_shared/automatico-inbound.ts';
import { automaticDiagnosticResponse } from './automatic-diagnostic.ts';

const BUILD = logBoot('kommo-process-inbound');
import { z } from 'npm:zod@3.23.8';
import { authorize, isAdminRequest } from '../_shared/authorize.ts';
import { phoneVariants } from '../_shared/prereserva.ts';
import {
  getKommoConfig,
  getLeadWithContacts,
  getContact,
  mainContactDecision,
  customFieldValue,
  customFieldByCode,
  normalizePhone,
  envNumber,
} from '../_shared/kommo.ts';
import {
  MAX_INTENTOS_INBOUND,
  STUCK_MINUTES_INBOUND,
  agotado,
  clasificarSkuTexto,
  decidirOrden,
  proximoIntentoInbound,
  sanitizarError,
  emparejarCliente,
  decidirAltaCliente,
  documentoValido,
} from '../_shared/inbound.ts';
import {
  CLAVE_CONTROL_PILOTO,
  parseControlPiloto,
  controlPermiteEvento,
  controlPermiteAlta,
  marcarConsumida,
  verificarLeadRemoto,
  prereservaCongelada,
  leadOcupadoPorOtroContrato,
  type ControlPiloto,
} from '../_shared/piloto-inbound.ts';

/**
 * Lee el control del piloto desde app_internal_config (tabla service-only).
 * Fail-closed: ante error de lectura devuelve ok:false y nadie procesa nada.
 */
async function leerControlPiloto(
  admin: SupabaseClient,
): Promise<{ ok: true; raw: string | null; control: ControlPiloto } | { ok: false }> {
  const { data, error } = await admin
    .from('app_internal_config')
    .select('value')
    .eq('key', CLAVE_CONTROL_PILOTO)
    .maybeSingle();
  if (error) return { ok: false };
  const raw = (data?.value ?? null) as string | null;
  return { ok: true, raw, control: parseControlPiloto(raw, new Date()) };
}

/**
 * Consume la autorización con compare-and-set sobre el valor exacto leído:
 * una segunda ejecución concurrente nunca encuentra el mismo valor.
 */
async function consumirAutorizacion(admin: SupabaseClient, rawPrevio: string, ahora: Date): Promise<void> {
  const consumida = marcarConsumida(rawPrevio, ahora);
  if (!consumida) return;
  await admin
    .from('app_internal_config')
    .update({ value: consumida, updated_at: ahora.toISOString() })
    .eq('key', CLAVE_CONTROL_PILOTO)
    .eq('value', rawPrevio);
}

/** Contratos (alquileres + envíos) que ya usan este Lead. Error de lectura → excepción (reintentable). */
async function contratosConLead(admin: SupabaseClient, leadId: number): Promise<string[]> {
  const a = await admin.from('alquileres').select('numero_contrato').eq('kommo_lead_id', leadId);
  if (a.error) throw new Error(a.error.message);
  const e = await admin.from('kommo_envios').select('numero_contrato').eq('kommo_lead_id', leadId);
  if (e.error) throw new Error(e.error.message);
  return [...(a.data ?? []), ...(e.data ?? [])].map((r: any) => r?.numero_contrato).filter(Boolean);
}

/** Ids de clientes activos que coinciden por contacto, documento y teléfono (consultas exactas). */
async function buscarCandidatos(admin: SupabaseClient, contactId: number | null, dni: string | null, telefono: string | null) {
  const ids = async (q: any) => { const { data, error } = await q.limit(5); if (error) throw new Error('INBOUND_IDENTITY_READ_FAILED'); return (data ?? []).map((r: any) => String(r.id)); };
  const base = () => admin.from('clientes').select('id').eq('activo', true);
  const tels = phoneVariants(telefono);
  return {
    porContacto: contactId ? await ids(base().eq('kommo_contact_id', contactId)) : [],
    porDocumento: dni && String(dni).trim() ? await ids(base().eq('dni', String(dni).trim())) : [],
    porTelefono: tels.length ? await ids(base().in('telefono', tels)) : [],
  };
}

const BodySchema = z.object({
  limite: z.number().int().min(1).max(20).optional(),
  evento_id: z.string().uuid().optional(),
});

function json(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** Convierte un valor de Kommo (timestamp o fecha ISO/dd-mm) a ISO string o null. */
function toIsoDate(raw: string | null): string | null {
  if (!raw) return null;
  const n = Number(raw);
  if (Number.isFinite(n) && n > 1_000_000_000) {
    return new Date((n < 1e12 ? n * 1000 : n)).toISOString();
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function toNumberOrNull(raw: string | null): number | null {
  if (raw == null) return null;
  const n = Number(String(raw).replace(/[^\d.,-]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

async function processRequest(req: Request, automatic?: {
  admin: SupabaseClient; guard: () => Promise<void>; raw: string; retainLock: () => void;
}, manual?: { guard: () => Promise<void>; retainLock: () => void }): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (isDiagnostic(req)) return await inboundDiagnosticResponse(req, BUILD, corsHeaders, isAdminRequest, async () => {
    // Diagnóstico solo admin: lee el MISMO control de PostgreSQL que el procesador.
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data, error } = await admin
      .from('app_internal_config')
      .select('value')
      .eq('key', CLAVE_CONTROL_PILOTO)
      .maybeSingle();
    if (error) return { error: error.message };
    return { raw: data?.value ?? null };
  });
  if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });

  const auth = automatic ? { ok: true, status: 200, admin: automatic.admin, message: '' } : await authorize(req, 'alquileres', 'write');
  if (!auth.ok || !auth.admin) return json(auth.status, { success: false, message: auth.message });
  const admin = auth.admin;
  // Un operador y el cron comparten el MISMO lock. La primera pasada manual
  // solo autentica y toma el singleton; la segunda revalida el modo.
  if (!automatic && !manual) {
    try {
      return await withAutomaticWorker(admin, (guard, retainLock) =>
        processRequest(req, undefined, { guard, retainLock }));
    } catch {
      return json(409, { success: false, code: 'INBOUND_MANUAL_BUSY_OR_UNCERTAIN' });
    }
  }
  if (manual) {
    try { await manual.guard(); }
    catch { return json(409, { success: false, code: 'INBOUND_MANUAL_STALE_WORKER' }); }
  }
  const autoRow = await admin.from('app_internal_config').select('value').eq('key', CLAVE_AUTOMATICO).maybeSingle();
  if (autoRow.error) return json(503, { success: false, message: 'INBOUND_CONTROL_READ_FAILED' });
  const autoControl = parseAutomatico(autoRow.data?.value);
  if (!automatic && autoControl.activo) return json(409, { success: false, message: 'Procesamiento continuo activo: revisión manual únicamente.' });
  if (automatic && (!autoControl.activo || automatic.raw !== autoRow.data?.value)) return json(200, { success: true, automatizacion: 'OFF', procesados: 0 });
  const ensureAutomatic = async () => {
    if (!automatic) return;
    await automatic.guard();
    const fresh = await admin.from('app_internal_config').select('value').eq('key', CLAVE_AUTOMATICO).maybeSingle();
    if (fresh.error || fresh.data?.value !== automatic.raw || !parseAutomatico(fresh.data?.value).activo) throw new Error('INBOUND_STOPPED');
  };
  const ensureManualBeforeClaim = async () => {
    if (!manual) return;
    await manual.guard();
    const fresh = await admin.from('app_internal_config').select('value').eq('key', CLAVE_AUTOMATICO).maybeSingle();
    if (fresh.error || parseAutomatico(fresh.data?.value).activo) throw new Error('INBOUND_MANUAL_STOPPED');
  };

  let raw: unknown = {};
  try { raw = await req.json(); } catch { raw = {}; }
  const parsed = BodySchema.safeParse(raw ?? {});
  if (!parsed.success) return json(400, { success: false, message: 'Datos inválidos.' });
  const limite = automatic && autoControl.activo ? autoControl.limite : parsed.data.limite ?? 5;

  let cfg;
  try { cfg = getKommoConfig(); }
  catch (e) { return json(503, { success: false, message: sanitizarError(e) }); }

  // Aislamiento del piloto (2F-5F.6F): la autorización vive SOLO en PostgreSQL
  // (app_internal_config, service-only). Nunca el cuerpo ni secretos antiguos.
  // Ante error de lectura el comportamiento es siempre cerrado.
  const ctl = await leerControlPiloto(admin);
  if (!ctl.ok) return json(503, { success: false, message: 'Control del piloto no legible; operación cerrada.' });
  const control = ctl.control;

  const pipelineCfg = envNumber('KOMMO_PIPELINE_ID');
  const stageCfg = envNumber('KOMMO_STAGE_DATOS_CLIENTE_ID');

  // Rescate previo: devuelve a la cola lo que quedó colgado en "procesando".
  // En piloto NO se ejecuta: el RPC es global y tocaría eventos de otros Leads.
  let rescatados = 0;
  if (!automatic && control.modo === 'apagado') try {
    const { data } = await admin.rpc('rescatar_eventos_inbound_colgados', { p_minutos: STUCK_MINUTES_INBOUND });
    rescatados = Number(data ?? 0) || 0;
  } catch { rescatados = 0; }

  // Candidatos elegibles: no agotados, reintentables y con el backoff cumplido.
  const ahoraIso = new Date().toISOString();
  let query = admin
    .from('kommo_eventos_inbound')
    .select('id, kommo_lead_id, pipeline_id, status_id, last_modified, intentos, estado, created_at, reintentable, proximo_intento_at, ultimo_intento_at')
    .in('estado', ['pendiente', 'error'])
    .eq('reintentable', true)
    .lt('intentos', MAX_INTENTOS_INBOUND)
    .or(`proximo_intento_at.is.null,proximo_intento_at.lte.${ahoraIso}`)
    .order('created_at', { ascending: true })
    .limit(limite);
  if (automatic && autoControl.activo) {
    query = query.gt('created_at', autoControl.inicioAt).eq('pipeline_id', PIPELINE_AUTOMATICO).eq('status_id', ETAPA_AUTOMATICA);
    if (autoControl.leadsQA) query = query.in('kommo_lead_id', autoControl.leadsQA);
  }
  if (parsed.data.evento_id) query = query.eq('id', parsed.data.evento_id);
  if (!automatic && control.modo === 'piloto') query = query.eq('kommo_lead_id', control.leadId).eq('id', control.eventoId);

  const { data: candidatos, error: errSel } = await query;
  if (errSel) return json(500, { success: false, message: sanitizarError(errSel.message) });
  if (!candidatos?.length) return json(200, { success: true, procesados: 0, rescatados, resultados: [] });

  const resultados: Record<string, unknown>[] = [];

  for (const ev of candidatos) {
    if (automatic && !elegibleAutomatico(autoControl, ev)) continue;
    try { await ensureAutomatic(); await ensureManualBeforeClaim(); }
    catch { return json(409, { success: false, code: 'INBOUND_MANUAL_OR_AUTOMATIC_STOPPED', resultados }); }
    const claimAt = new Date().toISOString();
    const intentos = (ev.intentos ?? 0) + 1;
    // En piloto, revalidación FRESCA antes del claim: un evento ajeno a la
    // autorización vigente nunca se toca; error de lectura → cerrado.
    if (!automatic && control.modo === 'piloto') {
      const fresco = await leerControlPiloto(admin);
      if (!fresco.ok || !controlPermiteEvento(fresco.control, ev.kommo_lead_id, ev.id)) {
        resultados.push({ id: ev.id, estado: 'omitido_piloto' });
        continue;
      }
    }

    // Claim atómico: solo avanza quien logra pasar de pendiente/error a procesando.
    const { data: claimed, error: claimError } = await admin
      .from('kommo_eventos_inbound')
      .update({
        estado: 'procesando',
        intentos,
        ultimo_intento_at: claimAt,
      })
      .eq('id', ev.id)
      .eq('intentos', ev.intentos)
      .in('estado', ['pendiente', 'error'])
      .eq('reintentable', true)
      .lt('intentos', MAX_INTENTOS_INBOUND)
      .select('id')
      .maybeSingle();
    if (claimError) return json(503, { success: false, code: 'INBOUND_CLAIM_FAILED' });
    if (!claimed) { resultados.push({ id: ev.id, estado: 'omitido' }); continue; }

    // Desde que una escritura puede llegar a PostgreSQL, un timeout o cambio de
    // configuracion no permite asumir que no hubo efecto. No borrar intentos.
    let posibleEfectoLocal = false;
    try {
      // Guard de orden: nunca dejar que un webhook antiguo pise datos más nuevos.
      const { data: previa, error: errPrevia } = await admin
        .from('kommo_prereservas')
        .select('id, kommo_last_modified, estado, cliente_id, alquiler_numero_contrato')
        .eq('kommo_lead_id', Number(ev.kommo_lead_id))
        .maybeSingle();

      if (errPrevia) throw new Error('INBOUND_PRERESERVA_READ_FAILED');
      const marcarIgnorado = async (motivo: string) => {
        const checkpoint = await admin.from('kommo_eventos_inbound').update({
          estado: 'ignorado', motivo_ignorado: motivo, reintentable: false,
          proximo_intento_at: null, procesado_at: new Date().toISOString(),
        }).eq('id', ev.id).eq('ultimo_intento_at', claimAt)
          .eq('estado', 'procesando').select('id').maybeSingle();
        if (checkpoint.error || !checkpoint.data) throw new Error('INBOUND_IGNORE_CHECKPOINT_FAILED');
        resultados.push({ id: ev.id, lead_id: ev.kommo_lead_id, estado: 'ignorado', motivo });
      };
      // Una prereserva ya convertida conserva su Lead contractual: jamás se reescribe.
      if (prereservaCongelada(previa?.estado)) { await marcarIgnorado('prereserva_convertida'); continue; }

      const decision = decidirOrden(ev.last_modified ?? null, previa?.kommo_last_modified ?? null);
      if (!decision.procesar) {
        await marcarIgnorado(decision.motivo);
        continue;
      }

      const lead = await getLeadWithContacts(cfg, Number(ev.kommo_lead_id));
      if (automatic || control.modo === 'piloto') {
        const v = verificarLeadRemoto(ev.kommo_lead_id, lead, automatic ? PIPELINE_AUTOMATICO : pipelineCfg, automatic ? ETAPA_AUTOMATICA : stageCfg);
        if (!v.ok) {
          if (v.motivo === 'config_missing') throw new Error('Configuración de embudo/etapa incompleta.');
          await marcarIgnorado(v.motivo); continue;
        }
      }
      // Nunca se elige un contacto arbitrario: varios sin principal → ambiguo (revisión).
      const contactoDecision = mainContactDecision(lead);
      const contactId = contactoDecision.contactId;
      const contacto = contactId ? await getContact(cfg, contactId) : null;

      if (contactId && Number(contacto?.id) !== contactId) throw new Error('INBOUND_CONTACT_MISMATCH');
      const nombre = String((contacto?.name ?? lead?.name ?? '')).trim().toUpperCase() || null;
      const telefonoCrudo = customFieldByCode(contacto, 'PHONE');
      const telefono = normalizePhone(telefonoCrudo);
      const dniRaw =
        customFieldValue(contacto, envNumber('KOMMO_FIELD_DNI')) ??
        customFieldValue(lead, envNumber('KOMMO_FIELD_DNI'));
      const dni = dniRaw ? String(dniRaw).replace(/\s+/g, '').toUpperCase() : null;
      const direccion =
        customFieldValue(lead, envNumber('KOMMO_FIELD_DIRECCION')) ??
        customFieldValue(contacto, envNumber('KOMMO_FIELD_DIRECCION'));
      const fechaRecoge = toIsoDate(customFieldValue(lead, envNumber('KOMMO_FIELD_FECHA_RECOGE')));
      const fechaDevuelve = toIsoDate(customFieldValue(lead, envNumber('KOMMO_FIELD_FECHA_DEVUELVE')));
      const skuCrudo = customFieldValue(lead, envNumber('KOMMO_FIELD_SKU'));
      const aCuenta = toNumberOrNull(customFieldValue(lead, envNumber('KOMMO_FIELD_A_CUENTA')));
      const medioPago = customFieldValue(lead, envNumber('KOMMO_FIELD_MEDIO_PAGO'));
      const total = Number.isFinite(Number(lead?.price)) ? Number(lead.price) : null;

      // El dato de disfraz puede ser SKU exacto o texto libre: nunca se asume SKU.
      const clasif = clasificarSkuTexto(skuCrudo);
      const skuTexto = clasif.esSkuExacto ? clasif.skus.join(', ') : null;
      const textoLibre = clasif.esSkuExacto ? null : (skuCrudo ?? null);

      const campos: Record<string, unknown> = {
        nombre, dni, telefono, direccion,
        fecha_recoge: fechaRecoge,
        fecha_devuelve: fechaDevuelve,
        sku_texto: skuTexto,
      };
      const faltantes = Object.entries(campos)
        .filter(([, v]) => v == null || v === '')
        .map(([k]) => k);
      if (contactoDecision.motivo === 'ambiguo') faltantes.push('contacto_principal_ambiguo');
      // Teléfono presente pero incompleto/no identificable: revisión, nunca se guarda corrupto.
      if (dni && !documentoValido(dni)) faltantes.push('documento_invalido');
      if (telefonoCrudo && String(telefonoCrudo).trim() && !telefono) faltantes.push('telefono_invalido');
      // Lead ya usado por otro contrato: no se reasigna ni habilita alta.
      const ocupadoPor = leadOcupadoPorOtroContrato(
        await contratosConLead(admin, Number(ev.kommo_lead_id)), previa?.alquiler_numero_contrato ?? null,
      );
      if (ocupadoPor.length || (automatic && customFieldValue(lead, envNumber('KOMMO_FIELD_CONTRATO')))) faltantes.push('lead_ocupado');

      // Emparejamiento automático SOLO si es inequívoco; nunca se pisa una elección previa.
      let matchPatch: Record<string, unknown> = {};
      let matchInfo: Record<string, unknown> = { motivo: 'preexistente' };
      let matchBloquea = false;
      if (automatic && previa?.cliente_id) {
        const candidates = await buscarCandidatos(admin, contactId, dni, telefono);
        const match = emparejarCliente(candidates);
        if (!match.ok || match.clienteId !== previa.cliente_id) {
          matchBloquea = true;
          faltantes.push('identidad_conflictiva');
        }
      }
      if (faltantes.includes('lead_ocupado')) {
        matchInfo = { motivo: 'lead_ocupado', contratos: ocupadoPor };
        matchBloquea = true;
      } else if (!previa?.cliente_id) {
        const cand = await buscarCandidatos(admin, contactId, dni, telefono);
        const m = emparejarCliente(cand);
        if (m.ok) {
          matchPatch = { cliente_id: m.clienteId, cliente_match_origen: m.origen };
          matchInfo = { origen: m.origen };
          // Solo se completa el contacto Kommo si está vacío; ningún otro dato se toca.
          if (contactId) {
            await ensureAutomatic();
            const clientRead = await admin.from('clientes').select('kommo_contact_id').eq('id', m.clienteId).single();
            if (clientRead.error || (clientRead.data.kommo_contact_id != null && Number(clientRead.data.kommo_contact_id) !== contactId)) throw new Error('INBOUND_CONTACT_CONFLICT');
            // El CAS puede actualizar cero filas si otro escritor vinculó este
            // cliente a otro Contact después de la lectura inicial.
            posibleEfectoLocal = true;
            const { data: linkedRows, error: errC } = await admin.from('clientes')
              .update({ kommo_contact_id: contactId })
              .eq('id', m.clienteId)
              .is('kommo_contact_id', null)
              .select('id');
            if (errC) throw new Error('INBOUND_CONTACT_LINK_FAILED');
            if (!linkedRows?.length) {
              // Aceptar el resultado únicamente si otro proceso asignó
              // exactamente el mismo Contact. Otro ID es un conflicto real.
              const { data: actual, error: rereadError } = await admin.from('clientes')
                .select('kommo_contact_id').eq('id', m.clienteId).single();
              if (rereadError || Number(actual?.kommo_contact_id) !== contactId) {
                throw new Error('INBOUND_CONTACT_CONFLICT');
              }
            }
          }
        } else if (m.motivo === 'sin_candidatos' && (automatic || control.modo === 'piloto')) {
          // Revalidación FRESCA inmediatamente antes de crear el cliente: la alta
          // solo procede si la autorización sigue vigente para ESTE evento exacto.
          const fresco = await leerControlPiloto(admin);
          if (!fresco.ok) throw new Error('Control del piloto no legible.');
          await ensureAutomatic();
          if (automatic || controlPermiteAlta(fresco.control, ev.kommo_lead_id, ev.id, lead?.id)) {
            // Alta segura (Fase 1): lock por contacto + relectura en la RPC.
            const alta = decidirAltaCliente({
              kommo_contact_id: contactId, nombreContacto: contacto?.name ?? null, dni, telefono, direccion,
            });
            if (!alta.crear) {
              matchInfo = { motivo: alta.motivo, detalle: alta.detalle };
              matchBloquea = true;
            } else {
              await ensureAutomatic();
              if (automatic) {
                const freshLead = await getLeadWithContacts(cfg, Number(ev.kommo_lead_id));
                if (!verificarLeadRemoto(ev.kommo_lead_id, freshLead, PIPELINE_AUTOMATICO, ETAPA_AUTOMATICA).ok
                  || mainContactDecision(freshLead).contactId !== contactId
                  || customFieldValue(freshLead, envNumber('KOMMO_FIELD_CONTRATO'))
                  || (await contratosConLead(admin, Number(ev.kommo_lead_id))).length) {
                  await marcarIgnorado('lead_dejo_de_ser_elegible'); continue;
                }
                await ensureAutomatic();
              }
              posibleEfectoLocal = true; // RPC puede hacer COMMIT aun si la respuesta se pierde.
              const { data: r, error: errA } = await admin.rpc('kommo_alta_cliente_inbound', {
                p_contact_id: alta.campos.kommo_contact_id,
                p_nombre: alta.campos.nombre,
                p_dni: alta.campos.dni,
                p_telefono: alta.campos.telefono,
                p_direccion: alta.campos.direccion,
              });
              if (errA) throw new Error(errA.message);
              const res = (r ?? {}) as { resultado?: string; cliente_id?: string; origen?: string; motivo?: string; detalle?: string };
              if ((res.resultado === 'creado' || res.resultado === 'existente') && res.cliente_id) {
                matchPatch = { cliente_id: res.cliente_id, cliente_match_origen: res.origen ?? 'NUEVO' };
                matchInfo = { origen: res.origen ?? 'NUEVO', alta: res.resultado, descartados: alta.descartados };
                // Documento o teléfono inválidos no se guardaron: la prereserva queda en revisión.
                if (alta.descartados.length) matchBloquea = true;
              } else {
                matchInfo = { motivo: res.motivo ?? 'conflicto', detalle: res.detalle ?? 'Alta no realizada.' };
                matchBloquea = true;
              }
            }
          } else {
            matchInfo = { motivo: m.motivo, detalle: m.detalle };
          }
        } else {
          matchInfo = { motivo: m.motivo, detalle: m.detalle };
          matchBloquea = m.motivo !== 'sin_candidatos';
        }
      }

      await ensureAutomatic();
      if (automatic) {
        const remote = await getLeadWithContacts(cfg, Number(ev.kommo_lead_id));
        if (!verificarLeadRemoto(ev.kommo_lead_id, remote, PIPELINE_AUTOMATICO, ETAPA_AUTOMATICA).ok || mainContactDecision(remote).contactId !== contactId) { await marcarIgnorado('lead_dejo_de_ser_elegible'); continue; }
        await ensureAutomatic();
      }
      const fila = {
          kommo_lead_id: Number(ev.kommo_lead_id),
          kommo_contact_id: contactId,
          pipeline_id: lead?.pipeline_id ?? ev.pipeline_id ?? null,
          status_id: lead?.status_id ?? ev.status_id ?? null,
          kommo_last_modified: ev.last_modified ?? null,
          ...campos,
          ...matchPatch,
          texto_disfraz_solicitado: textoLibre,
          total,
          a_cuenta: aCuenta,
          medio_pago: medioPago,
          estado: faltantes.length || matchBloquea ? 'requiere_revision' : 'completa',
          faltantes,
          payload: {
            lead: { id: lead?.id, name: lead?.name, price: lead?.price, pipeline_id: lead?.pipeline_id, status_id: lead?.status_id },
            contacto: { id: contacto?.id ?? null, name: contacto?.name ?? null },
            match: matchInfo,
          },
          ultimo_error: null,
        };
      // Escritura con compare-and-set (2F-5E): nunca una carrera pisa datos más nuevos,
      // una prereserva convertida ni un cliente asignado por otro proceso.
      if (!previa) {
        posibleEfectoLocal = true;
        const { error: errIns } = await admin.from('kommo_prereservas').insert(fila);
        // 23505: otro procesador creó la prereserva del mismo Lead → reintento con relectura.
        if (errIns) throw new Error(errIns.code === '23505' ? 'Prereserva creada en paralelo; se reevaluará.' : errIns.message);
      } else {
        posibleEfectoLocal = true;
        let upd = admin.from('kommo_prereservas').update(fila)
          .eq('id', previa.id)
          .neq('estado', 'convertida');
        upd = previa.kommo_last_modified == null
          ? upd.is('kommo_last_modified', null)
          : upd.eq('kommo_last_modified', previa.kommo_last_modified);
        upd = previa.cliente_id ? upd.eq('cliente_id', previa.cliente_id) : upd.is('cliente_id', null);
        const { data: updRows, error: errUp } = await upd.select('id');
        if (errUp) throw new Error(errUp.message);
        if (!updRows?.length) throw new Error('La prereserva cambió durante el proceso; se reevaluará.');
      }

      const completion = await admin
        .from('kommo_eventos_inbound')
        .update({
          estado: 'procesado',
          procesado_at: new Date().toISOString(),
          proximo_intento_at: null,
          ultimo_error: null,
        })
        .eq('id', ev.id)
          .eq('ultimo_intento_at', claimAt)
        .eq('estado', 'procesando').select('id').single();
      if (completion.error || !completion.data) throw new Error('INBOUND_COMPLETION_FAILED');

      // La autorización del piloto es de un solo uso: se consume tras procesar
      // con éxito (CAS sobre el valor leído; una réplica concurrente no encuentra
      // el mismo valor y no puede reutilizarla).
      if (!automatic && control.modo === 'piloto') {
        const fresco = await leerControlPiloto(admin);
        if (fresco.ok && fresco.raw) await consumirAutorizacion(admin, fresco.raw, new Date());
      }

      resultados.push({
        id: ev.id,
        lead_id: ev.kommo_lead_id,
        estado: 'procesado',
        faltantes,
        match: matchInfo,
        requiere_revision_disfraz: !clasif.esSkuExacto,
      });
    } catch (e) {
      const stopped = automatic && e instanceof Error && e.message === 'INBOUND_STOPPED';
      const partialReview = Boolean(automatic && posibleEfectoLocal);
      const message = stopped && !posibleEfectoLocal ? 'INBOUND_STOPPED'
        : partialReview ? 'INBOUND_PARTIAL_EFFECT_REVIEW'
        : automatic ? 'INBOUND_PROCESSING_FAILED' : sanitizarError(e);
      if (stopped && !posibleEfectoLocal) {
        // Solo antes de CUALQUIER posible efecto de negocio se puede restaurar
        // el estado y el contador previos. El checkpoint debe confirmarse.
        const restored = await admin.from('kommo_eventos_inbound')
          .update({ estado: ev.estado, intentos: ev.intentos, ultimo_intento_at: ev.ultimo_intento_at, proximo_intento_at: ev.proximo_intento_at })
          .eq('id', ev.id).eq('ultimo_intento_at', claimAt).eq('estado', 'procesando')
          .select('id').maybeSingle();
        if (restored.error || !restored.data) {
          (automatic ?? manual)?.retainLock();
          throw new Error('INBOUND_CHECKPOINT_UNCERTAIN');
        }
        break;
      }
      const seAgoto = agotado(intentos);
      console.error(JSON.stringify({ evt: 'kommo_process_inbound_error', evento: ev.id, intentos, detalle: message }));
      const persisted = await admin
        .from('kommo_eventos_inbound')
        .update({
          estado: 'error',
          ultimo_error: message,
          // Ante posible commit parcial, detener reintento autonomo y revisar.
          reintentable: !partialReview && !seAgoto,
          proximo_intento_at: partialReview || seAgoto ? null : proximoIntentoInbound(intentos),
        })
        .eq('id', ev.id).eq('ultimo_intento_at', claimAt).eq('estado', 'procesando')
        .select('id').maybeSingle();
      if (persisted.error || !persisted.data) {
        (automatic ?? manual)?.retainLock();
        throw new Error('INBOUND_CHECKPOINT_UNCERTAIN');
      }
      resultados.push({ id: ev.id, lead_id: ev.kommo_lead_id, estado: 'error', agotado: seAgoto || partialReview, mensaje: message });
    }
  }

  return json(200, { success: true, procesados: resultados.length, rescatados, resultados });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (url.searchParams.get('automatico') !== '1') return processRequest(req);
  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
  if (isDiagnostic(req)) return automaticDiagnosticResponse(req, admin, BUILD, corsHeaders, isAdminRequest);
  if (req.method !== 'POST') return json(405, { success: false });
  if (!await cronAutorizado(admin, req.headers.get('x-cron-token') ?? '')) return json(401, { success: false });
  const ctl = await admin.from('app_internal_config').select('value').eq('key', CLAVE_AUTOMATICO).maybeSingle();
  if (ctl.error) return json(503, { success: false, code: 'INBOUND_CONTROL_READ_FAILED' });
  if (!parseAutomatico(ctl.data?.value).activo) return json(200, { success: true, automatizacion: 'OFF', procesados: 0 });
  try {
    return await withAutomaticWorker(admin, async (guard, retainLock) => {
      const started = new Date().toISOString();
      const response = await processRequest(req, { admin, guard, raw: ctl.data.value, retainLock });
      const result = await response.clone().json();
      await admin.from('app_internal_config').upsert({ key: CLAVE_ULTIMA, value: JSON.stringify({ inicio: started, fin: new Date().toISOString(), http: response.status, procesados: result.procesados ?? 0, resultados: (result.resultados ?? []).map((r: any) => ({ id: r.id, estado: r.estado, revision: !!r.faltantes?.length, duplicado: ['ambiguo', 'conflicto'].includes(r.match?.motivo) })) }) });
      return response;
    });
  } catch { return json(409, { success: false, code: 'INBOUND_WORKER_BUSY_OR_FAILED' }); }
});
