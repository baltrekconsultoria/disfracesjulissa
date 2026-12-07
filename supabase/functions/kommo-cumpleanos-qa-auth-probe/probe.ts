import { verifyKommoSalesbotJwt } from '../_shared/kommo-salesbot-jwt.ts';

const QA_URL = 'https://bjfzbpyfnwshdkmdfxcn.supabase.co';
const LEAD_ID = 65255419;
const MAX_BODY_BYTES = 8192;
const ACK_BUDGET_MS = 1100;
const CALLBACK_TIMEOUT_MS = 1500;
const RESULT_TIMEOUT_MS = 1000;
const PURPOSE = 'disfraces_julissa_widget_compatibility_probe';

type CallbackResult = {
  state: 'callback_accepted' | 'callback_rejected' | 'callback_unknown';
  httpStatus: number | null;
};

type ProbeEvent =
  | { evt: 'ack_ready'; execution_id: string; elapsed_ms: number }
  | { evt: 'claim_unconfirmed' | 'callback_not_scheduled'; execution_id: string }
  | { evt: 'callback_result'; execution_id: string; state: CallbackResult['state']; http_status: number | null; persisted: boolean };

type ProbeDependencies = {
  getEnv: (name: string) => string | undefined;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  waitUntil?: (task: Promise<void>) => void;
  report: (event: ProbeEvent) => void;
};

function positiveId(value: string | undefined, max = Number.MAX_SAFE_INTEGER): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 && id <= max && String(id) === value ? id : null;
}

function config(get: ProbeDependencies['getEnv']) {
  if (get('KOMMO_QA_AUTH_PROBE_ENABLED') !== 'true') return null;
  const qaUrl = get('SUPABASE_URL');
  if (qaUrl !== QA_URL && qaUrl !== `${QA_URL}/`) return null;

  const botId = positiveId(get('KOMMO_QA_AUTH_PROBE_BOT_ID'), 2147483647);
  const accountId = positiveId(get('KOMMO_ACCOUNT_ID'));
  const subdomain = get('KOMMO_SUBDOMAIN');
  const clientUid = get('KOMMO_SALESBOT_WIDGET_CLIENT_UID');
  const widgetSecret = get('KOMMO_SALESBOT_WIDGET_SECRET');
  const callbackToken = get('KOMMO_QA_AUTH_PROBE_CALLBACK_ACCESS_TOKEN');
  const serviceKey = get('SUPABASE_SERVICE_ROLE_KEY');
  if (!botId || botId === 97050 || !accountId || !subdomain || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain) || subdomain !== subdomain.trim()) return null;
  if (!clientUid?.trim() || !widgetSecret?.trim() || !serviceKey?.trim()) return null;
  if (!callbackToken || !/^[A-Za-z0-9._~+/-]+=*$/.test(callbackToken) || callbackToken !== callbackToken.trim()) return null;

  return { botId, accountId, subdomain, clientUid, widgetSecret, callbackToken, serviceKey };
}

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

async function readProbeBody(req: Request, signal: AbortSignal) {
  const reader = req.body?.getReader();
  if (!reader) return null;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const buffer = new Uint8Array(MAX_BODY_BYTES);
    let length = 0;
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (signal.aborted) return null;
      if (done) break;
      if (length + value.length > buffer.length) {
        cancel();
        return null;
      }
      buffer.set(value, length);
      length += value.length;
    }
    if (signal.aborted) return null;

    const body = object(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length))));
    const data = object(body?.data);
    if (!body || Object.keys(body).length !== 3 || !data || typeof body.token !== 'string' || typeof body.return_url !== 'string') return null;
    if (data.purpose !== PURPOSE || !Object.hasOwn(data, 'lead_id') ||
      Object.keys(data).some((key) => key !== 'purpose' && key !== 'lead_id' && key !== 'contact_id')) return null;
    // The widget supplies a contact placeholder. Its resolution does not participate in authorization.
    return { token: body.token, returnUrl: body.return_url, leadId: data.lead_id };
  } catch {
    return null;
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

function callbackUrl(raw: string, subdomain: string, botId: number): string | null {
  const prefix = `https://${subdomain}.kommo.com/api/v4/salesbot/${botId}/continue/`;
  if (!raw.startsWith(prefix)) return null;
  const continueId = positiveId(raw.slice(prefix.length), 2147483647);
  return continueId ? `${prefix}${continueId}` : null;
}

async function diagnosticRpc(
  send: ProbeDependencies['fetch'],
  serviceKey: string,
  name: 'claim_kommo_qa_auth_probe' | 'finish_kommo_qa_auth_probe',
  params: Record<string, string | number | null>,
  signal: AbortSignal,
): Promise<boolean> {
  const response = await send(`${QA_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    redirect: 'error',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
    signal,
  });
  if (response.status !== 200) {
    void response.body?.cancel().catch(() => {});
    throw new Error('Diagnostic RPC failed');
  }
  const matched: unknown = await response.json();
  if (typeof matched !== 'boolean') throw new Error('Unexpected diagnostic RPC response');
  return matched;
}

async function continueProbe(send: ProbeDependencies['fetch'], url: string, token: string): Promise<CallbackResult> {
  try {
    const response = await send(url, {
      method: 'POST',
      redirect: 'manual',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ data: { status: 'qa_auth_ok' } }),
      signal: AbortSignal.timeout(CALLBACK_TIMEOUT_MS),
    });
    void response.body?.cancel().catch(() => {});
    const status = response.status;
    if (status === 202) return { state: 'callback_accepted', httpStatus: status };
    if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
      return { state: 'callback_rejected', httpStatus: status };
    }
    return { state: 'callback_unknown', httpStatus: status || null };
  } catch {
    return { state: 'callback_unknown', httpStatus: null };
  }
}

async function continueAndRecord(
  deps: ProbeDependencies,
  url: string,
  settings: NonNullable<ReturnType<typeof config>>,
  executionId: string,
) {
  const result = await continueProbe(deps.fetch, url, settings.callbackToken);
  const persisted = await diagnosticRpc(deps.fetch, settings.serviceKey, 'finish_kommo_qa_auth_probe', {
    p_execution_id: executionId,
    p_state: result.state,
    p_http_status: result.httpStatus,
  }, AbortSignal.timeout(RESULT_TIMEOUT_MS)).catch(() => false);
  deps.report({ evt: 'callback_result', execution_id: executionId, state: result.state, http_status: result.httpStatus, persisted });
}

const json = (status: number, code: string) => Response.json({ code }, { status });

export function createAuthProbeHandler(deps: ProbeDependencies) {
  return async (req: Request): Promise<Response> => {
    const start = performance.now();
    if (req.method !== 'POST') return json(405, 'METHOD_NOT_ALLOWED');
    const settings = config(deps.getEnv);
    if (!settings || !deps.waitUntil) return json(404, 'PROBE_CLOSED');

    const budget = AbortSignal.timeout(ACK_BUDGET_MS);
    const body = await readProbeBody(req, budget);
    if (budget.aborted) return json(503, 'ACK_BUDGET_EXCEEDED');
    if (!body) return json(400, 'INVALID_PAYLOAD');
    const claims = await verifyKommoSalesbotJwt(body.token, settings.widgetSecret, {
      account_id: settings.accountId,
      subdomain: settings.subdomain,
      entity_type: 'leads',
      entity_id: LEAD_ID,
      client_uid: settings.clientUid,
    }, undefined, { strictClaims: true });
    if (!claims) return json(401, 'UNAUTHORIZED');
    if (body.leadId !== LEAD_ID && body.leadId !== String(LEAD_ID)) return json(403, 'QA_LEAD_NOT_ALLOWED');
    const url = callbackUrl(body.returnUrl, settings.subdomain, settings.botId);
    if (!url) return json(400, 'INVALID_RETURN_URL');
    if (budget.aborted || performance.now() - start >= ACK_BUDGET_MS) return json(503, 'ACK_BUDGET_EXCEEDED');

    const executionId = crypto.randomUUID();
    try {
      const claimed = await diagnosticRpc(deps.fetch, settings.serviceKey, 'claim_kommo_qa_auth_probe', {
        p_bot_id: settings.botId,
        p_execution_id: executionId,
      }, budget);
      if (!claimed) return json(409, 'PROBE_NOT_ARMED_OR_CONSUMED');
    } catch {
      // A lost response may hide a committed claim. Never continue from that request.
      deps.report({ evt: 'claim_unconfirmed', execution_id: executionId });
      return json(503, 'CLAIM_UNCONFIRMED');
    }
    if (budget.aborted || performance.now() - start >= ACK_BUDGET_MS) {
      deps.report({ evt: 'callback_not_scheduled', execution_id: executionId });
      return json(503, 'ACK_BUDGET_EXCEEDED');
    }

    // Let the handler return the ACK before starting egress on a later turn.
    const handoff = Promise.withResolvers<boolean>();
    try {
      deps.waitUntil(handoff.promise.then((startCallback) => {
        if (startCallback) return continueAndRecord(deps, url, settings, executionId);
      }));
    } catch {
      handoff.resolve(false);
      deps.report({ evt: 'callback_not_scheduled', execution_id: executionId });
      return json(503, 'CALLBACK_NOT_SCHEDULED');
    }
    setTimeout(() => handoff.resolve(true), 0);
    deps.report({ evt: 'ack_ready', execution_id: executionId, elapsed_ms: Math.round(performance.now() - start) });
    return json(200, 'AUTHENTICATED');
  };
}
