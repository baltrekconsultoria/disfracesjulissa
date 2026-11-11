import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.23.8';
import { esRespuestaCumpleanos, parseFechaCumpleanos } from '../_shared/cumpleanos.ts';
import { customFieldOptionId, customFieldValue, envNumber, getContact, getKommoConfig, getLeadWithContacts, leadPerteneceAContacto, mainContactDecision, updateContactFields } from '../_shared/kommo.ts';
import { verifyKommoSalesbotJwt } from '../_shared/kommo-salesbot-jwt.ts';

const Payload = z.object({
  message_id: z.string().trim().min(8).max(200), lead_id: z.number().int().positive(), contact_id: z.number().int().positive(),
  tipo_respuesta: z.enum(['fecha', 'rechazo', 'baja_marketing']), respuesta: z.string().trim().max(32).optional(),
  consentimiento_version: z.string().trim().min(1).max(80),
});
const Body = z.object({ token: z.string().min(20), data: Payload });
function json(status: number, body: Record<string, unknown>) { return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }); }
const MARKETING_SELECTOR_FIELD_ID = 3903510;
const MARKETING_OPT_IN_ENUM_ID = 3149406;
const MARKETING_OPT_OUT_ENUM_ID = 3149408;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { success: false, code: 'METHOD_NOT_ALLOWED' });
  let raw: unknown; try { raw = await req.json(); } catch { return json(400, { success: false, code: 'INVALID_BODY' }); }
  const parsed = Body.safeParse(raw); if (!parsed.success) return json(400, { success: false, code: 'INVALID_PAYLOAD' });
  const input = parsed.data.data;
  if (!esRespuestaCumpleanos(input.tipo_respuesta)) return json(400, { success: false, code: 'INVALID_RESPONSE_KIND' });
  const accountId = envNumber('KOMMO_ACCOUNT_ID'); const clientUid = Deno.env.get('KOMMO_SALESBOT_WIDGET_CLIENT_UID');
  const widgetSecret = Deno.env.get('KOMMO_SALESBOT_WIDGET_SECRET'); const subdomain = Deno.env.get('KOMMO_SUBDOMAIN');
  if (!accountId || !clientUid || !widgetSecret || !subdomain || !await verifyKommoSalesbotJwt(parsed.data.token, widgetSecret, { account_id: accountId, subdomain, entity_type: 'leads', entity_id: input.lead_id, client_uid: clientUid })) return json(401, { success: false, code: 'UNAUTHORIZED' });
  const fecha = input.tipo_respuesta === 'fecha' ? parseFechaCumpleanos(input.respuesta ?? '') : null;
  if (input.tipo_respuesta === 'fecha' && !fecha) return json(200, { success: true, outcome: 'fecha_invalida', retry_prompt: 'Solicita el cumpleaños en formato DD/MM.' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const inserted = await admin.from('kommo_cumpleanos_eventos').insert({ message_id: input.message_id, kommo_lead_id: input.lead_id, kommo_contact_id: input.contact_id, tipo_respuesta: input.tipo_respuesta, fecha_normalizada: fecha?.texto ?? null }).select('id').maybeSingle();
  if (inserted.error && inserted.error.code !== '23505') return json(500, { success: false, code: 'EVENT_PERSIST_FAILED' });
  const claim = await admin.rpc('claim_kommo_cumpleanos_evento', { p_message_id: input.message_id, p_owner: crypto.randomUUID() });
  const lease = claim.data?.[0] as { id: string; accion: string; claim_token: string; claim_generation: number; claim_phase: string } | undefined;
  if (claim.error || !lease) return json(500, { success: false, code: 'EVENT_CLAIM_FAILED' });
  if (lease.accion === 'duplicate') return json(200, { success: true, outcome: 'duplicado' });
  if (lease.accion === 'busy') return json(202, { success: false, code: 'EVENT_IN_PROGRESS' });
  const fence = (patch: Record<string, unknown>) => admin.from('kommo_cumpleanos_eventos').update(patch).eq('id', lease.id).eq('claim_token', lease.claim_token).eq('claim_generation', lease.claim_generation);
  const fail = async (code: string, status = 403) => { await fence({ estado: 'error', ultimo_error_codigo: code, claim_expires_at: null }); return json(status, { success: false, code }); };
  let remoteAttempted = lease.claim_phase === 'remote_attempted';
  try {
    const cfg = getKommoConfig(); const lead = await getLeadWithContacts(cfg, input.lead_id); const main = mainContactDecision(lead);
    const expectedPipeline = envNumber('KOMMO_CUMPLEANOS_PIPELINE_ID'); const expectedStage = envNumber('KOMMO_CUMPLEANOS_DEVOLUCION_STAGE_ID');
    if (!expectedPipeline || !expectedStage) return await fail('CUMPLEANOS_STAGE_NOT_CONFIGURED', 500);
    if (!leadPerteneceAContacto(lead, input.contact_id) || main.contactId !== input.contact_id) return await fail('LEAD_CONTACT_MISMATCH');
    if (Number(lead.pipeline_id) !== expectedPipeline || Number(lead.status_id) !== expectedStage) return await fail('LEAD_NOT_IN_RETURN_STAGE');
    const local = await admin.from('alquileres').select('cliente_id, clientes!inner(id, kommo_contact_id, cumpleanos_dia, cumpleanos_mes)').eq('kommo_lead_id', input.lead_id).neq('estado', 'anulado').eq('clientes.kommo_contact_id', input.contact_id);
    const rows = local.data ?? []; const ids = [...new Set(rows.map((r: any) => String(r.cliente_id)))];
    if (local.error || ids.length !== 1) return await fail('LOCAL_CLIENT_MISMATCH');
    const clienteId = ids[0]; const cliente = (rows[0] as any).clientes;
    if (input.tipo_respuesta !== 'baja_marketing') {
      const requiredVersion = Deno.env.get('KOMMO_MARKETING_CONSENT_VERSION');
      const consent = await admin.from('cliente_consentimientos_promocionales').select('estado, version').eq('cliente_id', clienteId).order('aceptado_at', { ascending: false }).limit(1).maybeSingle();
      if (!requiredVersion || consent.error || consent.data?.estado !== 'aceptado' || consent.data.version !== requiredVersion) return await fail('MARKETING_CONSENT_NOT_CURRENT');
    }
    if (input.tipo_respuesta === 'rechazo') {
      await fence({ cliente_id: clienteId, estado: 'rechazado', claim_phase: 'local_confirmed', lovable_actualizado_at: new Date().toISOString(), claim_expires_at: null, ultimo_error_codigo: null });
      return json(200, { success: true, outcome: 'rechazado' });
    }
    const contact = await getContact(cfg, input.contact_id);
    if (input.tipo_respuesta === 'fecha') {
      const fieldId = envNumber('KOMMO_CONTACT_FIELD_CUMPLEANOS_DDMM'); if (!fieldId) return await fail('KOMMO_BIRTHDAY_FIELD_NOT_CONFIGURED', 500);
      const localBirthday = cliente?.cumpleanos_dia && cliente?.cumpleanos_mes ? `${String(cliente.cumpleanos_dia).padStart(2, '0')}/${String(cliente.cumpleanos_mes).padStart(2, '0')}` : null;
      const remoteBirthday = customFieldValue(contact, fieldId);
      if ((localBirthday && localBirthday !== fecha!.texto) || (remoteBirthday && remoteBirthday !== fecha!.texto)) return await fail('BIRTHDAY_ALREADY_RECORDED');
      if (lease.accion === 'reconcile' && !localBirthday && remoteBirthday !== fecha!.texto) {
        await fence({ estado: 'reconciliacion_pendiente', ultimo_error_codigo: 'REMOTE_EFFECT_UNCONFIRMED', claim_expires_at: null });
        return json(202, { success: false, code: 'RECONCILIATION_REQUIRED' });
      }
      if (!localBirthday && !remoteBirthday) {
        await fence({ cliente_id: clienteId, claim_phase: 'remote_attempted' });
        remoteAttempted = true;
        await updateContactFields(cfg, input.contact_id, [{ field_id: fieldId, value: fecha!.texto }]);
        await fence({ claim_phase: 'remote_confirmed', kommo_actualizado_at: new Date().toISOString() });
      }
      if (!localBirthday) {
        const write = await admin.from('clientes').update({ cumpleanos_dia: fecha!.dia, cumpleanos_mes: fecha!.mes, cumpleanos_actualizado_at: new Date().toISOString() }).eq('id', clienteId).is('cumpleanos_dia', null).is('cumpleanos_mes', null);
        if (write.error) throw new Error('LOCAL_BIRTHDAY_WRITE_FAILED');
      }
      await fence({ cliente_id: clienteId, estado: 'guardado', claim_phase: 'local_confirmed', lovable_actualizado_at: new Date().toISOString(), claim_expires_at: null, ultimo_error_codigo: null });
      return json(200, { success: true, outcome: localBirthday || remoteBirthday ? 'ya_registrado' : 'guardado' });
    }
    const subscriptionField = envNumber('KOMMO_CONTACT_FIELD_MARKETING_SUSCRIPCION_ID');
    if (subscriptionField !== MARKETING_SELECTOR_FIELD_ID) return await fail('KOMMO_MARKETING_SUBSCRIPTION_SELECTOR_NOT_CONFIGURED', 500);
    const evidence = await admin.from('cliente_consentimientos_promocionales').upsert({ cliente_id: clienteId, estado: 'baja', origen: 'kommo_salesbot_cumpleanos', version: Deno.env.get('KOMMO_MARKETING_CONSENT_VERSION') ?? 'unknown', kommo_lead_id: input.lead_id, kommo_contact_id: input.contact_id, mensaje_id: input.message_id }, { onConflict: 'mensaje_id', ignoreDuplicates: true });
    if (evidence.error) throw new Error('MARKETING_CONSENT_WRITE_FAILED');
    if (lease.accion === 'reconcile' && customFieldOptionId(contact, subscriptionField) !== MARKETING_OPT_OUT_ENUM_ID) {
      await fence({ estado: 'reconciliacion_pendiente', ultimo_error_codigo: 'REMOTE_EFFECT_UNCONFIRMED', claim_expires_at: null });
      return json(202, { success: false, code: 'RECONCILIATION_REQUIRED' });
    }
    if (customFieldOptionId(contact, subscriptionField) !== MARKETING_OPT_OUT_ENUM_ID) {
      await fence({ cliente_id: clienteId, claim_phase: 'remote_attempted' });
      remoteAttempted = true;
      await updateContactFields(cfg, input.contact_id, [{ field_id: subscriptionField, value: 'OPT_OUT', enum_id: MARKETING_OPT_OUT_ENUM_ID }]);
      await fence({ claim_phase: 'remote_confirmed', kommo_actualizado_at: new Date().toISOString() });
    }
    await fence({ cliente_id: clienteId, estado: 'baja_marketing', claim_phase: 'local_confirmed', lovable_actualizado_at: new Date().toISOString(), claim_expires_at: null, ultimo_error_codigo: null });
    return json(200, { success: true, outcome: 'baja_marketing' });
  } catch (error) {
    const code = error instanceof Error ? error.message.slice(0, 120) : 'UNEXPECTED_ERROR';
    if (remoteAttempted) await fence({ estado: 'reconciliacion_pendiente', ultimo_error_codigo: code, claim_expires_at: null });
    else await fence({ estado: 'error', ultimo_error_codigo: code, claim_expires_at: null });
    console.error(JSON.stringify({ evt: 'kommo_cumpleanos_error', code }));
    return json(500, { success: false, code: 'PROCESSING_FAILED' });
  }
});
