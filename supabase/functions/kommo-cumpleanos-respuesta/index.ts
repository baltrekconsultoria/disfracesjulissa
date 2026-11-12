// Fast receiver only: it never reads Kommo or mutates a Contact.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { envNumber } from '../_shared/kommo.ts';
import { WidgetBody, normalizeWidgetData, tokenFingerprint } from '../_shared/kommo-cumpleanos-receiver.ts';
import { verifyKommoSalesbotJwt } from '../_shared/kommo-salesbot-jwt.ts';
import { continueKommoSalesbot, validatedKommoSalesbotReturnUrl } from '../_shared/kommo-salesbot-return.ts';

function json(status: number, body: Record<string, unknown>) { return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }); }

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { success: false, code: 'METHOD_NOT_ALLOWED' });
  let raw: unknown; try { raw = await req.json(); } catch { return json(400, { success: false, code: 'INVALID_BODY' }); }
  const parsed = WidgetBody.safeParse(raw);
  if (!parsed.success) return json(400, { success: false, code: 'INVALID_PAYLOAD' });
  const { token, data, return_url } = parsed.data;
  const accountId = envNumber('KOMMO_ACCOUNT_ID'), subdomain = Deno.env.get('KOMMO_SUBDOMAIN');
  const clientUid = Deno.env.get('KOMMO_SALESBOT_WIDGET_CLIENT_UID'), secret = Deno.env.get('KOMMO_SALESBOT_WIDGET_SECRET');
  if (!accountId || !subdomain || !clientUid || !secret || !await verifyKommoSalesbotJwt(token, secret, { account_id: accountId, subdomain, entity_type: 'leads', entity_id: data.lead_id, client_uid: clientUid })) return json(401, { success: false, code: 'UNAUTHORIZED' });
  const returnUrl = validatedKommoSalesbotReturnUrl(return_url, subdomain);
  if (!returnUrl) return json(400, { success: false, code: 'INVALID_RETURN_URL' });
  const normalized = normalizeWidgetData(data);
  if (!normalized) return json(400, { success: false, code: 'INVALID_RESPONSE_KIND' });
  // Kommo does not document a signed/stable message id for widget_request.
  if (Deno.env.get('KOMMO_CUMPLEANOS_RECEIVER_ENABLED') !== 'true' || Deno.env.get('KOMMO_CUMPLEANOS_EVENT_ID_SOURCE') !== 'qa_verified') return json(503, { success: false, code: 'EVENT_ID_NOT_VERIFIED' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const stored = await admin.from('kommo_cumpleanos_eventos').insert({
    message_id: normalized.message_id, jwt_fingerprint: await tokenFingerprint(token), kommo_lead_id: normalized.lead_id,
    kommo_contact_id: normalized.contact_id, tipo_respuesta: normalized.tipo_respuesta, fecha_normalizada: normalized.fecha_normalizada ?? (normalized.tipo_respuesta === 'fecha' ? 'INVALID' : null),
    estado: normalized.fecha_valida ? 'pendiente' : 'fecha_invalida',
  }).select('id').maybeSingle();
  if (stored.error && stored.error.code !== '23505') return json(503, { success: false, code: 'EVENT_PERSIST_FAILED' });
  // return_url is a capability: never persist/log it; unknown effects are never replayed.
  const continuation = await continueKommoSalesbot(returnUrl).catch(() => 'unknown' as const);
  if (stored.data?.id) await admin.from('kommo_cumpleanos_eventos').update({ continuacion_estado: continuation, continuado_at: continuation === 'continued' ? new Date().toISOString() : null }).eq('id', stored.data.id);
  if (continuation !== 'continued') return json(503, { success: false, code: 'CONTINUATION_UNCERTAIN' });
  return json(200, { success: true, outcome: stored.data ? 'queued' : 'duplicate' });
});
