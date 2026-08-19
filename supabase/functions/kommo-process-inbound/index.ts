// Procesador manual (operador/admin) de eventos inbound de Kommo.
// INERTE: no crea alquileres ni toca inventario. Solo llena `kommo_prereservas`.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.23.8';
import { authorize } from '../_shared/authorize.ts';
import {
  getKommoConfig,
  getLeadWithContacts,
  getContact,
  mainContactId,
  customFieldValue,
  customFieldByCode,
  normalizePhone,
  envNumber,
} from '../_shared/kommo.ts';

const MAX_INTENTOS = 5;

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
  catch (e) { return json(200, { success: false, message: e instanceof Error ? e.message : 'Kommo sin configurar.' }); }

  // Selección de candidatos
  let query = admin
    .from('kommo_eventos_inbound')
    .select('id, kommo_lead_id, pipeline_id, status_id, intentos, estado')
    .in('estado', ['pendiente', 'error'])
    .lt('intentos', MAX_INTENTOS)
    .order('created_at', { ascending: true })
    .limit(limite);
  if (parsed.data.evento_id) query = query.eq('id', parsed.data.evento_id);

  const { data: candidatos, error: errSel } = await query;
  if (errSel) return json(500, { success: false, message: errSel.message });
  if (!candidatos?.length) return json(200, { success: true, procesados: 0, resultados: [] });

  const resultados: Record<string, unknown>[] = [];

  for (const ev of candidatos) {
    // Claim idempotente: solo avanza quien logra pasar de pendiente/error a procesando.
    const { data: claimed } = await admin
      .from('kommo_eventos_inbound')
      .update({ estado: 'procesando', intentos: (ev.intentos ?? 0) + 1 })
      .eq('id', ev.id)
      .in('estado', ['pendiente', 'error'])
      .select('id')
      .maybeSingle();
    if (!claimed) { resultados.push({ id: ev.id, estado: 'omitido' }); continue; }

    try {
      const lead = await getLeadWithContacts(cfg, Number(ev.kommo_lead_id));
      const contactId = mainContactId(lead);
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
      const skuTexto = customFieldValue(lead, envNumber('KOMMO_FIELD_SKU'));
      const aCuenta = toNumberOrNull(customFieldValue(lead, envNumber('KOMMO_FIELD_A_CUENTA')));
      const medioPago = customFieldValue(lead, envNumber('KOMMO_FIELD_MEDIO_PAGO'));
      const total = Number.isFinite(Number(lead?.price)) ? Number(lead.price) : null;

      const campos: Record<string, unknown> = {
        nombre, dni, telefono, direccion,
        fecha_recoge: fechaRecoge,
        fecha_devuelve: fechaDevuelve,
        sku_texto: skuTexto,
      };
      const faltantes = Object.entries(campos)
        .filter(([, v]) => v == null || v === '')
        .map(([k]) => k);

      const { error: errUp } = await admin
        .from('kommo_prereservas')
        .upsert({
          kommo_lead_id: Number(ev.kommo_lead_id),
          kommo_contact_id: contactId,
          pipeline_id: lead?.pipeline_id ?? ev.pipeline_id ?? null,
          status_id: lead?.status_id ?? ev.status_id ?? null,
          ...campos,
          total,
          a_cuenta: aCuenta,
          medio_pago: medioPago,
          estado: faltantes.length ? 'requiere_revision' : 'completa',
          faltantes,
          payload: {
            lead: { id: lead?.id, name: lead?.name, price: lead?.price, pipeline_id: lead?.pipeline_id, status_id: lead?.status_id },
            contacto: { id: contacto?.id ?? null, name: contacto?.name ?? null },
          },
          ultimo_error: null,
        }, { onConflict: 'kommo_lead_id' });
      if (errUp) throw new Error(errUp.message);

      await admin
        .from('kommo_eventos_inbound')
        .update({ estado: 'procesado', procesado_at: new Date().toISOString(), ultimo_error: null })
        .eq('id', ev.id);

      resultados.push({ id: ev.id, lead_id: ev.kommo_lead_id, estado: 'procesado', faltantes });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Error desconocido';
      console.error('kommo-process-inbound:', message);
      await admin
        .from('kommo_eventos_inbound')
        .update({ estado: 'error', ultimo_error: message.slice(0, 500) })
        .eq('id', ev.id);
      resultados.push({ id: ev.id, lead_id: ev.kommo_lead_id, estado: 'error', mensaje: message });
    }
  }

  return json(200, { success: true, procesados: resultados.length, resultados });
});
