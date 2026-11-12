// Fast receiver only: it never reads Kommo or mutates a Contact.
import { envNumber } from '../_shared/kommo.ts';
import { WidgetBody, normalizeWidgetData } from '../_shared/kommo-cumpleanos-receiver.ts';
import { verifyKommoSalesbotJwt } from '../_shared/kommo-salesbot-jwt.ts';
import { validatedKommoSalesbotReturnUrl } from '../_shared/kommo-salesbot-return.ts';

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
  // Do not permit a configuration flag to bless unsigned payload data.  This
  // opens only after the server-issued capture-attempt protocol is implemented
  // and demonstrated in isolated Kommo QA.
  return json(503, { success: false, code: 'CAPTURE_PROTOCOL_NOT_CONFIGURED' });
});
