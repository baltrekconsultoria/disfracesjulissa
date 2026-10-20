// Procesador manual (operador/admin) de eventos inbound de Kommo — F2.1.
// No crea alquileres ni toca inventario: solo llena `kommo_prereservas`.
// La conversión a alquiler es un paso posterior y explícito.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { logBoot, isDiagnostic, diagnosticResponse } from '../_shared/build-info.ts';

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
  altaAutomaticaActiva,
  decidirAltaCliente,
} from '../_shared/inbound.ts';

/** Ids de clientes activos que coinciden por contacto, documento y teléfono (consultas exactas). */
async function buscarCandidatos(admin: any, contactId: number | null, dni: string | null, telefono: string | null) {
  const ids = async (q: any) => { const { data } = await q.limit(5); return (data ?? []).map((r: any) => String(r.id)); };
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (isDiagnostic(req)) return await diagnosticResponse(req, BUILD, corsHeaders, isAdminRequest);
  if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });

  const auth = await authorize(req, 'alquileres', 'write');
  if (!auth.ok || !auth.admin) return json(auth.status, { success: false, message: auth.message });
  const admin = auth.admin;

  let raw: unknown = {};
  try { raw = await req.json(); } catch { raw = {}; }
  const parsed = BodySchema.safeParse(raw ?? {});
  if (!parsed.success) return json(400, { success: false, message: 'Datos inválidos.' });
  const limite = parsed.data.limite ?? 5;

  let cfg;
  try { cfg = getKommoConfig(); }
  catch (e) { return json(503, { success: false, message: sanitizarError(e) }); }

  // Rescate previo: devuelve a la cola lo que quedó colgado en "procesando".
  let rescatados = 0;
  try {
    const { data } = await admin.rpc('rescatar_eventos_inbound_colgados', { p_minutos: STUCK_MINUTES_INBOUND });
    rescatados = Number(data ?? 0) || 0;
  } catch { rescatados = 0; }

  // Candidatos elegibles: no agotados, reintentables y con el backoff cumplido.
  const ahoraIso = new Date().toISOString();
  let query = admin
    .from('kommo_eventos_inbound')
    .select('id, kommo_lead_id, pipeline_id, status_id, last_modified, intentos, estado')
    .in('estado', ['pendiente', 'error'])
    .eq('reintentable', true)
    .lt('intentos', MAX_INTENTOS_INBOUND)
    .or(`proximo_intento_at.is.null,proximo_intento_at.lte.${ahoraIso}`)
    .order('created_at', { ascending: true })
    .limit(limite);
  if (parsed.data.evento_id) query = query.eq('id', parsed.data.evento_id);

  const { data: candidatos, error: errSel } = await query;
  if (errSel) return json(500, { success: false, message: sanitizarError(errSel.message) });
  if (!candidatos?.length) return json(200, { success: true, procesados: 0, rescatados, resultados: [] });

  const resultados: Record<string, unknown>[] = [];

  for (const ev of candidatos) {
    const intentos = (ev.intentos ?? 0) + 1;

    // Claim atómico: solo avanza quien logra pasar de pendiente/error a procesando.
    const { data: claimed } = await admin
      .from('kommo_eventos_inbound')
      .update({
        estado: 'procesando',
        intentos,
        ultimo_intento_at: new Date().toISOString(),
      })
      .eq('id', ev.id)
      .in('estado', ['pendiente', 'error'])
      .eq('reintentable', true)
      .lt('intentos', MAX_INTENTOS_INBOUND)
      .select('id')
      .maybeSingle();
    if (!claimed) { resultados.push({ id: ev.id, estado: 'omitido' }); continue; }

    try {
      // Guard de orden: nunca dejar que un webhook antiguo pise datos más nuevos.
      const { data: previa } = await admin
        .from('kommo_prereservas')
        .select('id, kommo_last_modified, estado, cliente_id')
        .eq('kommo_lead_id', Number(ev.kommo_lead_id))
        .maybeSingle();

      const decision = decidirOrden(ev.last_modified ?? null, previa?.kommo_last_modified ?? null);
      if (!decision.procesar) {
        await admin
          .from('kommo_eventos_inbound')
          .update({
            estado: 'ignorado',
            motivo_ignorado: decision.motivo,
            reintentable: false,
            proximo_intento_at: null,
            procesado_at: new Date().toISOString(),
          })
          .eq('id', ev.id);
        resultados.push({ id: ev.id, lead_id: ev.kommo_lead_id, estado: 'ignorado', motivo: decision.motivo });
        continue;
      }

      const lead = await getLeadWithContacts(cfg, Number(ev.kommo_lead_id));
      // Nunca se elige un contacto arbitrario: varios sin principal → ambiguo (revisión).
      const contactoDecision = mainContactDecision(lead);
      const contactId = contactoDecision.contactId;
      const contacto = contactId ? await getContact(cfg, contactId) : null;

      const nombre = (contacto?.name ?? lead?.name ?? null) || null;
      const telefono = normalizePhone(customFieldByCode(contacto, 'PHONE'));
      const dni =
        customFieldValue(contacto, envNumber('KOMMO_FIELD_DNI')) ??
        customFieldValue(lead, envNumber('KOMMO_FIELD_DNI'));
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

      // Emparejamiento automático SOLO si es inequívoco; nunca se pisa una elección previa.
      let matchPatch: Record<string, unknown> = {};
      let matchInfo: Record<string, unknown> = { motivo: 'preexistente' };
      let matchBloquea = false;
      if (!previa?.cliente_id) {
        const cand = await buscarCandidatos(admin, contactId, dni, telefono);
        const m = emparejarCliente(cand);
        if (m.ok) {
          matchPatch = { cliente_id: m.clienteId, cliente_match_origen: m.origen };
          matchInfo = { origen: m.origen };
          // Solo se completa el contacto Kommo si está vacío; ningún otro dato se toca.
          if (contactId) {
            const { error: errC } = await admin.from('clientes')
              .update({ kommo_contact_id: contactId })
              .eq('id', m.clienteId)
              .is('kommo_contact_id', null);
            if (errC) throw new Error(errC.message);
          }
        } else if (m.motivo === 'sin_candidatos' && altaAutomaticaActiva(Deno.env.get('KOMMO_INBOUND_ALTA_AUTOMATICA'))) {
          // Alta segura (Fase 1): lock por contacto + relectura en la RPC.
          const alta = decidirAltaCliente({
            kommo_contact_id: contactId, nombreContacto: contacto?.name ?? null, dni, telefono, direccion,
          });
          if (!alta.crear) {
            matchInfo = { motivo: alta.motivo, detalle: alta.detalle };
            matchBloquea = true;
          } else {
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
          matchBloquea = m.motivo !== 'sin_candidatos';
        }
      }

      const { error: errUp } = await admin
        .from('kommo_prereservas')
        .upsert({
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
        }, { onConflict: 'kommo_lead_id' });
      if (errUp) throw new Error(errUp.message);

      await admin
        .from('kommo_eventos_inbound')
        .update({
          estado: 'procesado',
          procesado_at: new Date().toISOString(),
          proximo_intento_at: null,
          ultimo_error: null,
        })
        .eq('id', ev.id);

      resultados.push({
        id: ev.id,
        lead_id: ev.kommo_lead_id,
        estado: 'procesado',
        faltantes,
        match: matchInfo,
        requiere_revision_disfraz: !clasif.esSkuExacto,
      });
    } catch (e) {
      const message = sanitizarError(e);
      const seAgoto = agotado(intentos);
      console.error(JSON.stringify({ evt: 'kommo_process_inbound_error', evento: ev.id, intentos, detalle: message }));
      await admin
        .from('kommo_eventos_inbound')
        .update({
          estado: 'error',
          ultimo_error: message,
          reintentable: !seAgoto,
          proximo_intento_at: seAgoto ? null : proximoIntentoInbound(intentos),
        })
        .eq('id', ev.id);
      resultados.push({ id: ev.id, lead_id: ev.kommo_lead_id, estado: 'error', agotado: seAgoto, mensaje: message });
    }
  }

  return json(200, { success: true, procesados: resultados.length, rescatados, resultados });
});
