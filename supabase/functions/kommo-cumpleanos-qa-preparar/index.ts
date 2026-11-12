// Isolated QA only. It never reads/writes a Lead or birthday/contact data.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.23.8';
import { envNumber } from '../_shared/kommo.ts';
import { qaLeadAllowlist, qaPrepareAllowed, tokenFingerprint } from '../_shared/kommo-cumpleanos-qa.ts';
import { verifyKommoSalesbotJwt } from '../_shared/kommo-salesbot-jwt.ts';
import { continueKommoSalesbot, validatedKommoSalesbotReturnUrl } from '../_shared/kommo-salesbot-return.ts';

const Data = z.object({ purpose: z.literal('qa_prepare_attempt'), lead_id: z.number().int().positive() }).strict();
const Body = z.object({ token: z.string().min(20), data: Data, return_url: z.string().min(1).max(2048) }).strict();
const json = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { success: false, code: 'METHOD_NOT_ALLOWED' });
  let raw: unknown; try { raw = await req.json(); } catch { return json(400, { success: false, code: 'INVALID_BODY' }); }
  const parsed = Body.safeParse(raw); if (!parsed.success) return json(400, { success: false, code: 'INVALID_PAYLOAD' });
  const { token, data, return_url } = parsed.data;
  const accountId = envNumber('KOMMO_ACCOUNT_ID'), subdomain = Deno.env.get('KOMMO_SUBDOMAIN');
  const uid = Deno.env.get('KOMMO_SALESBOT_WIDGET_CLIENT_UID'), secret = Deno.env.get('KOMMO_SALESBOT_WIDGET_SECRET');
  if (!accountId || !subdomain || !uid || !secret || !await verifyKommoSalesbotJwt(token, secret, { account_id: accountId, subdomain, entity_type: 'leads', entity_id: data.lead_id, client_uid: uid })) return json(401, { success: false, code: 'UNAUTHORIZED' });
  if (!qaPrepareAllowed(Deno.env.get('KOMMO_CUMPLEANOS_QA_ENABLED'), qaLeadAllowlist(Deno.env.get('KOMMO_CUMPLEANOS_QA_LEADS')), data.lead_id)) return json(403, { success: false, code: 'QA_LEAD_NOT_ALLOWED' });
  const returnUrl = validatedKommoSalesbotReturnUrl(return_url, subdomain); if (!returnUrl) return json(400, { success: false, code: 'INVALID_RETURN_URL' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const id = crypto.randomUUID(), fingerprint = await tokenFingerprint(token);
  const inserted = await admin.from('kommo_cumpleanos_qa_intentos').insert({ id, kommo_lead_id: data.lead_id, jwt_fingerprint: fingerprint, estado: 'continuando' }).select('id').maybeSingle();
  if (inserted.error?.code === '23505') return json(200, { success: true, outcome: 'duplicate_or_open' });
  if (inserted.error || !inserted.data) return json(503, { success: false, code: 'ATTEMPT_PERSIST_FAILED' });
  // QA is deliberately non-recoverable: do not retain the capability URL. A lost response is uncertainty, never a second POST.
  const continuation = await continueKommoSalesbot(returnUrl, { status: 'qa_ready', attempt_id: id }).catch(() => 'unknown' as const);
  const state = continuation === 'continued' ? 'abierto' : continuation === 'rejected' ? 'continuacion_rechazada' : 'continuacion_incierta';
  await admin.from('kommo_cumpleanos_qa_intentos').update({ estado: state, continuado_at: continuation === 'continued' ? new Date().toISOString() : null, ultimo_error_codigo: continuation === 'continued' ? null : `CONTINUATION_${continuation.toUpperCase()}` }).eq('id', id).eq('estado', 'continuando');
  return continuation === 'continued' ? json(200, { success: true, outcome: 'prepared' }) : json(503, { success: false, code: 'CONTINUATION_UNCERTAIN' });
});
