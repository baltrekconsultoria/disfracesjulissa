// Isolated QA only. It never reads/writes a Lead or birthday/contact data.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.23.8';
import { envNumber } from '../_shared/kommo.ts';
import { prepareQaAttempt, qaLeadAllowlist, qaPrepareAllowed, tokenFingerprint, type QaAttemptStore } from '../_shared/kommo-cumpleanos-qa.ts';
import { verifyKommoSalesbotJwt } from '../_shared/kommo-salesbot-jwt.ts';
import { continueKommoSalesbot, validatedKommoSalesbotReturnUrl } from '../_shared/kommo-salesbot-return.ts';

const LeadId = z.string().regex(/^[1-9][0-9]{0,15}$/).transform(Number).pipe(z.number().int().positive().safe());
const Data = z.object({ purpose: z.literal('qa_prepare_attempt'), lead_id: LeadId }).strict();
const Body = z.object({ token: z.string().min(20), data: Data, return_url: z.string().min(1).max(2048) }).strict();
const json = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { success: false, code: 'METHOD_NOT_ALLOWED' });
  let raw: unknown;
  try {
    // Read the original numeric spelling before JSON parsing can hide exponents or round fractions.
    raw = JSON.parse(await req.text(), (key, value: unknown, context?: { source?: string }) => {
      return key === 'lead_id' && typeof value === 'number' ? context?.source : value;
    });
  } catch {
    return json(400, { success: false, code: 'INVALID_BODY' });
  }
  const parsed = Body.safeParse(raw); if (!parsed.success) return json(400, { success: false, code: 'INVALID_PAYLOAD' });
  const { token, data, return_url } = parsed.data;
  const accountId = envNumber('KOMMO_ACCOUNT_ID'), subdomain = Deno.env.get('KOMMO_SUBDOMAIN');
  const uid = Deno.env.get('KOMMO_SALESBOT_WIDGET_CLIENT_UID'), secret = Deno.env.get('KOMMO_SALESBOT_WIDGET_SECRET');
  if (!accountId || !subdomain || !uid || !secret || !await verifyKommoSalesbotJwt(token, secret, { account_id: accountId, subdomain, entity_type: 'leads', entity_id: data.lead_id, client_uid: uid })) return json(401, { success: false, code: 'UNAUTHORIZED' });
  if (!qaPrepareAllowed(Deno.env.get('KOMMO_CUMPLEANOS_QA_ENABLED'), qaLeadAllowlist(Deno.env.get('KOMMO_CUMPLEANOS_QA_LEADS')), data.lead_id)) return json(403, { success: false, code: 'QA_LEAD_NOT_ALLOWED' });
  const returnUrl = validatedKommoSalesbotReturnUrl(return_url, subdomain); if (!returnUrl) return json(400, { success: false, code: 'INVALID_RETURN_URL' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const id = crypto.randomUUID(), fingerprint = await tokenFingerprint(token);
  const store: QaAttemptStore = {
    async insert(input) {
      const result = await admin.from('kommo_cumpleanos_qa_intentos')
        .insert({ id: input.id, kommo_lead_id: input.leadId, jwt_fingerprint: input.fingerprint, estado: 'continuando' })
        .select('id').maybeSingle();
      if (result.error?.code === '23505') return 'duplicate';
      return result.error || !result.data ? 'failed' : 'inserted';
    },
    async markContinuation(input) {
      await admin.from('kommo_cumpleanos_qa_intentos')
        .update({ estado: input.state, continuado_at: input.continuedAt, ultimo_error_codigo: input.errorCode })
        .eq('id', input.id).eq('estado', 'continuando');
    },
  };
  const outcome = await prepareQaAttempt(
    { id, leadId: data.lead_id, fingerprint }, store,
    (attemptId) => continueKommoSalesbot(returnUrl, { status: 'qa_ready', attempt_id: attemptId }),
  );
  if (outcome === 'duplicate_or_open') return json(200, { success: true, outcome });
  if (outcome === 'persist_failed') return json(503, { success: false, code: 'ATTEMPT_PERSIST_FAILED' });
  return outcome === 'prepared'
    ? json(200, { success: true, outcome })
    : json(503, { success: false, code: 'CONTINUATION_UNCERTAIN' });
});
