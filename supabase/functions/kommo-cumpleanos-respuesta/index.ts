import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.23.8';
import { esRespuestaCumpleanos, parseFechaCumpleanos } from '../_shared/cumpleanos.ts';
import { getKommoConfig, getLeadWithContacts, leadPerteneceAContacto, mainContactDecision, updateContactFields } from '../_shared/kommo.ts';

const Body = z.object({
  message_id: z.string().trim().min(8).max(200),
  lead_id: z.number().int().positive(),
  contact_id: z.number().int().positive(),
  tipo_respuesta: z.enum(['fecha', 'rechazo', 'baja_marketing']),
  respuesta: z.string().trim().max(32).optional(),
  consentimiento_version: z.string().trim().min(1).max(80),
});

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function safeEqual(a: string, b: string): boolean {
  const aa = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  if (aa.length !== bb.length) return false;
  let difference = 0;
  for (let i = 0; i < aa.length; i++) difference |= aa[i] ^ bb[i];
  return difference === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { success: false, code: 'METHOD_NOT_ALLOWED' });
  const secret = Deno.env.get('KOMMO_CUMPLEANOS_WEBHOOK_TOKEN');
  if (!secret || !safeEqual(req.headers.get('x-kommo-cumpleanos-token') ?? '', secret)) {
    return json(401, { success: false, code: 'UNAUTHORIZED' });
  }

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { success: false, code: 'INVALID_BODY' }); }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json(400, { success: false, code: 'INVALID_PAYLOAD' });
  const input = parsed.data;
  if (!esRespuestaCumpleanos(input.tipo_respuesta)) return json(400, { success: false, code: 'INVALID_RESPONSE_KIND' });

  const fecha = input.tipo_respuesta === 'fecha' ? parseFechaCumpleanos(input.respuesta ?? '') : null;
  if (input.tipo_respuesta === 'fecha' && !fecha) {
    return json(200, { success: true, outcome: 'fecha_invalida', retry_prompt: 'Solicita el cumpleaños en formato DD/MM.' });
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const initial = await admin.from('kommo_cumpleanos_eventos').insert({
    message_id: input.message_id,
    kommo_lead_id: input.lead_id,
    kommo_contact_id: input.contact_id,
    tipo_respuesta: input.tipo_respuesta,
    fecha_normalizada: fecha?.texto ?? null,
    estado: 'procesando',
  }).select('id, estado').maybeSingle();
  let eventId = initial.data?.id as string | undefined;
  if (initial.error?.code === '23505') {
    const existing = await admin.from('kommo_cumpleanos_eventos').select('id, estado').eq('message_id', input.message_id).maybeSingle();
    // Un error previo puede haber ocurrido después del PATCH remoto: repetir el
    // mismo valor es idempotente y permite reparar Lovable sin crear otro evento.
    if (existing.data?.estado !== 'error') return json(200, { success: true, outcome: 'duplicado', estado: existing.data?.estado ?? 'desconocido' });
    eventId = existing.data.id;
  }
  if (initial.error && initial.error.code !== '23505') return json(500, { success: false, code: 'EVENT_PERSIST_FAILED' });
  if (!eventId) return json(500, { success: false, code: 'EVENT_PERSIST_FAILED' });

  try {
    const lead = await getLeadWithContacts(getKommoConfig(), input.lead_id);
    const decision = mainContactDecision(lead);
    if (!leadPerteneceAContacto(lead, input.contact_id) || decision.contactId !== input.contact_id) {
      await admin.from('kommo_cumpleanos_eventos').update({ estado: 'error', ultimo_error_codigo: 'LEAD_CONTACT_MISMATCH' }).eq('id', eventId);
      return json(403, { success: false, code: 'LEAD_CONTACT_MISMATCH' });
    }
    const local = await admin.from('alquileres')
      .select('cliente_id, clientes!inner(id, kommo_contact_id)')
      .eq('kommo_lead_id', input.lead_id)
      .neq('estado', 'anulado')
      .eq('clientes.kommo_contact_id', input.contact_id);
    const clienteIds = [...new Set((local.data ?? []).map((row: any) => String(row.cliente_id)))];
    if (local.error || clienteIds.length !== 1) {
      await admin.from('kommo_cumpleanos_eventos').update({ estado: 'error', ultimo_error_codigo: 'LOCAL_CLIENT_MISMATCH' }).eq('id', eventId);
      return json(403, { success: false, code: 'LOCAL_CLIENT_MISMATCH' });
    }
    const clienteId = clienteIds[0];

    if (input.tipo_respuesta === 'fecha') {
      const fieldId = Number(Deno.env.get('KOMMO_CONTACT_FIELD_CUMPLEANOS_DDMM'));
      if (!Number.isSafeInteger(fieldId) || fieldId <= 0) throw new Error('KOMMO_BIRTHDAY_FIELD_NOT_CONFIGURED');
      await updateContactFields(getKommoConfig(), input.contact_id, [{ field_id: fieldId, value: fecha!.texto }]);
      const localWrite = await admin.from('clientes').update({ cumpleanos_dia: fecha!.dia, cumpleanos_mes: fecha!.mes, cumpleanos_actualizado_at: new Date().toISOString() }).eq('id', clienteId);
      if (localWrite.error) throw new Error('LOCAL_BIRTHDAY_WRITE_FAILED');
      await admin.from('kommo_cumpleanos_eventos').update({ cliente_id: clienteId, estado: 'guardado', kommo_actualizado_at: new Date().toISOString(), lovable_actualizado_at: new Date().toISOString(), ultimo_error_codigo: null }).eq('id', eventId);
      return json(200, { success: true, outcome: 'guardado' });
    }

    const estado = input.tipo_respuesta === 'baja_marketing' ? 'baja' : 'rechazado';
    const evidence = await admin.from('cliente_consentimientos_promocionales').upsert({
      cliente_id: clienteId, estado, origen: 'kommo_salesbot_cumpleanos', version: input.consentimiento_version,
      kommo_lead_id: input.lead_id, kommo_contact_id: input.contact_id, mensaje_id: input.message_id,
    }, { onConflict: 'mensaje_id', ignoreDuplicates: true });
    if (evidence.error) throw new Error('MARKETING_CONSENT_WRITE_FAILED');
    await admin.from('kommo_cumpleanos_eventos').update({ cliente_id: clienteId, estado: input.tipo_respuesta === 'baja_marketing' ? 'baja_marketing' : 'rechazado', lovable_actualizado_at: new Date().toISOString(), ultimo_error_codigo: null }).eq('id', eventId);
    return json(200, { success: true, outcome: input.tipo_respuesta === 'baja_marketing' ? 'baja_marketing' : 'rechazado' });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'UNEXPECTED_ERROR';
    await admin.from('kommo_cumpleanos_eventos').update({ estado: 'error', ultimo_error_codigo: code.slice(0, 120) }).eq('id', eventId);
    console.error(JSON.stringify({ evt: 'kommo_cumpleanos_error', code }));
    return json(500, { success: false, code: 'PROCESSING_FAILED' });
  }
});
