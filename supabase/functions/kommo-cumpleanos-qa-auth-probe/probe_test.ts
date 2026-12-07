import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createAuthProbeHandler } from './probe.ts';

const QA_URL = 'https://bjfzbpyfnwshdkmdfxcn.supabase.co';
const CLAIM_RPC = `${QA_URL}/rest/v1/rpc/claim_kommo_qa_auth_probe`;
const RESULT_RPC = `${QA_URL}/rest/v1/rpc/finish_kommo_qa_auth_probe`;
const LEAD_ID = 65255419;
const BOT_ID = 12345;
const SECRET = 'synthetic-widget-secret';
const CALLBACK_TOKEN = 'synthetic-admin-access-token';
const SERVICE_KEY = 'synthetic-service-role-key';
const CLAIMS = { account_id: 321, subdomain: 'qa-synthetic', entity_type: 'leads', entity_id: LEAD_ID, client_uid: 'qa-widget' };
const RETURN_URL = `https://${CLAIMS.subdomain}.kommo.com/api/v4/salesbot/${BOT_ID}/continue/23456`;
const DATA = { purpose: 'disfraces_julissa_widget_compatibility_probe', lead_id: String(LEAD_ID), contact_id: '98765432' };
const ENV = {
  SUPABASE_URL: QA_URL,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  KOMMO_ACCOUNT_ID: '321',
  KOMMO_SUBDOMAIN: CLAIMS.subdomain,
  KOMMO_SALESBOT_WIDGET_CLIENT_UID: CLAIMS.client_uid,
  KOMMO_SALESBOT_WIDGET_SECRET: SECRET,
  KOMMO_CUMPLEANOS_QA_ENABLED: 'false',
  KOMMO_QA_AUTH_PROBE_ENABLED: 'true',
  KOMMO_QA_AUTH_PROBE_BOT_ID: String(BOT_ID),
  KOMMO_QA_AUTH_PROBE_CALLBACK_ACCESS_TOKEN: CALLBACK_TOKEN,
};

function sign(claims: Record<string, unknown> = CLAIMS, secret = SECRET, alg = 'HS256') {
  const parts = [JSON.stringify({ alg }), JSON.stringify(claims)].map((value) => Buffer.from(value).toString('base64url'));
  const input = parts.join('.');
  return `${input}.${createHmac('sha256', secret).update(input).digest('base64url')}`;
}

function makeBody(overrides: Record<string, unknown> = {}) {
  return { token: sign(), data: DATA, return_url: RETURN_URL, ...overrides };
}

type Dependencies = Parameters<typeof createAuthProbeHandler>[0];

function fixture({
  env = ENV as Record<string, string | undefined>,
  arm = true,
  callback = () => Promise.resolve(new Response(null, { status: 202 })),
  claimResponse = () => Response.json(true),
  finishResponse = () => Response.json(true),
  background = true,
}: {
  env?: Record<string, string | undefined>;
  arm?: boolean;
  callback?: (signal: AbortSignal) => Promise<Response>;
  claimResponse?: () => Response | Promise<Response>;
  finishResponse?: () => Response;
  background?: boolean;
} = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const reports: Parameters<Dependencies['report']>[0][] = [];
  const tasks: Promise<void>[] = [];
  let armed = arm;
  let executionId: string | undefined;
  const unexpected: string[] = [];
  const fakeFetch: Dependencies['fetch'] = async (url, init) => {
    calls.push({ url, init });
    if (url === CLAIM_RPC) {
      if (!armed) return Response.json(false);
      armed = false;
      executionId = JSON.parse(String(init.body)).p_execution_id;
      return await claimResponse();
    }
    if (url === RESULT_RPC) {
      if (JSON.parse(String(init.body)).p_execution_id !== executionId) return Response.json(false);
      return finishResponse();
    }
    if (url === RETURN_URL && init.signal) return await callback(init.signal);
    unexpected.push(url);
    throw new Error('Unexpected outbound request');
  };
  const handle = createAuthProbeHandler({
    getEnv: (key) => env[key],
    fetch: fakeFetch,
    waitUntil: background ? (task) => { tasks.push(task); } : undefined,
    report: (event) => { reports.push(event); },
  });
  const post = (body = makeBody()) => handle(new Request('https://probe.invalid/', {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
  }));
  const complete = async () => {
    await Promise.all(tasks);
    assert.deepEqual(unexpected, []);
  };
  return { calls, reports, tasks, post, complete, handle };
}

Deno.test('closed without the separate enable flag, QA project, bot, credentials or waitUntil', async () => {
  for (const env of [
    { ...ENV, KOMMO_QA_AUTH_PROBE_ENABLED: undefined },
    { ...ENV, KOMMO_QA_AUTH_PROBE_ENABLED: 'false', KOMMO_CUMPLEANOS_QA_ENABLED: 'true' },
    { ...ENV, SUPABASE_URL: 'https://not-qa.invalid' },
    { ...ENV, KOMMO_QA_AUTH_PROBE_BOT_ID: undefined },
    { ...ENV, KOMMO_QA_AUTH_PROBE_BOT_ID: '97050' },
    { ...ENV, KOMMO_QA_AUTH_PROBE_BOT_ID: '01' },
    { ...ENV, KOMMO_QA_AUTH_PROBE_CALLBACK_ACCESS_TOKEN: undefined },
    { ...ENV, KOMMO_QA_AUTH_PROBE_CALLBACK_ACCESS_TOKEN: '  ' },
    { ...ENV, KOMMO_QA_AUTH_PROBE_CALLBACK_ACCESS_TOKEN: 'invalid\r\nheader' },
    { ...ENV, KOMMO_ACCOUNT_ID: undefined },
    { ...ENV, KOMMO_SUBDOMAIN: undefined },
    { ...ENV, KOMMO_SALESBOT_WIDGET_CLIENT_UID: undefined },
    { ...ENV, KOMMO_SALESBOT_WIDGET_SECRET: undefined },
    { ...ENV, SUPABASE_SERVICE_ROLE_KEY: undefined },
  ]) {
    const test = fixture({ env });
    assert.equal((await test.post()).status, 404);
    assert.deepEqual(test.calls, []);
  }
  const test = fixture({ background: false });
  assert.equal((await test.post()).status, 404);
  assert.deepEqual(test.calls, []);
});

Deno.test('invalid HMAC, algorithm, identity and malformed temporal or ID claims never claim a run', async () => {
  const now = Math.floor(Date.now() / 1000);
  const test = fixture();
  for (const token of [
    sign(CLAIMS, 'wrong-secret'), sign(CLAIMS, SECRET, 'HS512'),
    sign({ ...CLAIMS, account_id: 322 }), sign({ ...CLAIMS, subdomain: 'other' }),
    sign({ ...CLAIMS, entity_type: 'contacts' }), sign({ ...CLAIMS, entity_id: LEAD_ID + 1 }),
    sign({ ...CLAIMS, client_uid: 'other' }), sign({ ...CLAIMS, entity_id: [LEAD_ID] }),
    sign({ ...CLAIMS, account_id: '0321' }), sign({ ...CLAIMS, exp: now - 60 }),
    sign({ ...CLAIMS, iat: now + 60 }), sign({ ...CLAIMS, nbf: now + 60 }),
    sign({ ...CLAIMS, exp: String(now + 60) }), sign({ ...CLAIMS, client_uid: [CLAIMS.client_uid] }),
  ]) {
    assert.equal((await test.post(makeBody({ token }))).status, 401);
  }
  assert.deepEqual(test.calls, []);
});

Deno.test('rejects a mismatched Lead, invalid envelope and oversized request before storage', async () => {
  const test = fixture();
  assert.equal((await test.post(makeBody({ data: { ...DATA, lead_id: LEAD_ID + 1 } }))).status, 403);
  assert.equal((await test.post(makeBody({ data: { ...DATA, lead_id: '{{lead.id}}' } }))).status, 403);
  assert.equal((await test.post(makeBody({ data: { ...DATA, purpose: 'qa_prepare_attempt' } }))).status, 400);
  assert.equal((await test.post(makeBody({ data: { purpose: DATA.purpose } }))).status, 400);
  assert.equal((await test.post(makeBody({ data: { ...DATA, phone: '000000000' } }))).status, 400);
  assert.equal((await test.post(makeBody({ extra: true }))).status, 400);
  assert.equal((await test.post(makeBody({ extra: 'x'.repeat(8192) }))).status, 400);
  assert.equal((await test.handle(new Request('https://probe.invalid/'))).status, 405);
  assert.deepEqual(test.calls, []);
});

Deno.test('contact_id is optional and cannot substitute for the signed Lead', async () => {
  const test = fixture();
  const data = { purpose: DATA.purpose, lead_id: DATA.lead_id };
  const token = sign({ ...CLAIMS, entity_id: LEAD_ID + 1 });
  assert.equal((await test.post(makeBody({ token, data: { ...data, contact_id: DATA.lead_id } }))).status, 401);
  assert.deepEqual(test.calls, []);
  assert.equal((await test.post(makeBody({ data }))).status, 200);
  await test.complete();
});

Deno.test('accepts only the canonical HTTPS salesbot continuation for the configured bot', async () => {
  const test = fixture();
  for (const return_url of [
    RETURN_URL.replace('https:', 'http:'), RETURN_URL.replace(CLAIMS.subdomain, 'other'),
    RETURN_URL.replace(`/${BOT_ID}/`, '/97050/'), RETURN_URL.replace(`/${BOT_ID}/`, '/22222/'),
    RETURN_URL.replace('/salesbot/', '/marketingbot/'), RETURN_URL.replace('.com/', '.com:443/'),
    RETURN_URL.replace('https://', 'https://user@'), RETURN_URL.replace('/api/', '/x/../api/'),
    RETURN_URL.replace('23456', '023456'), RETURN_URL.replace('23456', '2147483648'),
    RETURN_URL + '?x=1', RETURN_URL + '?', RETURN_URL + '#', RETURN_URL + '\n',
  ]) assert.equal((await test.post(makeBody({ return_url }))).status, 400);
  assert.deepEqual(test.calls, []);
});

Deno.test('returns 200 before the callback and sends the exact OAuth contract with no business I/O', async () => {
  const callback = Promise.withResolvers<Response>();
  const test = fixture({ callback: () => callback.promise });
  const response = await test.post();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { code: 'AUTHENTICATED' });
  assert.deepEqual(test.calls.map(({ url }) => url), [CLAIM_RPC]);
  assert.equal(test.tasks.length, 1);
  callback.resolve(new Response(null, { status: 202 }));
  await test.complete();
  assert.deepEqual(test.calls.map(({ url }) => url), [CLAIM_RPC, RETURN_URL, RESULT_RPC]);
  const claim = JSON.parse(String(test.calls[0].init.body));
  assert.deepEqual(Object.keys(claim).sort(), ['p_bot_id', 'p_execution_id']);
  assert.equal(claim.p_bot_id, BOT_ID);
  assert.match(claim.p_execution_id, /^[0-9a-f-]{36}$/);
  const [, outbound, recorded] = test.calls;
  assert.equal(outbound.init.method, 'POST');
  assert.equal(outbound.init.redirect, 'manual');
  assert.deepEqual(outbound.init.headers, {
    Authorization: `Bearer ${CALLBACK_TOKEN}`, 'Content-Type': 'application/json', Accept: 'application/json',
  });
  assert.deepEqual(JSON.parse(String(outbound.init.body)), { data: { status: 'qa_auth_ok' } });
  assert.deepEqual(JSON.parse(String(recorded.init.body)), {
    p_execution_id: claim.p_execution_id, p_state: 'callback_accepted', p_http_status: 202,
  });
  const evidence = JSON.stringify([test.reports, String(test.calls[0].init.body), String(recorded.init.body)]);
  for (const sensitive of [DATA.contact_id, sign(), SECRET, SERVICE_KEY, CALLBACK_TOKEN, RETURN_URL, DATA.purpose]) {
    assert.equal(evidence.includes(sensitive), false);
  }
});

Deno.test('documents 401/404 as rejection, and redirects, unexpected 2xx and transient statuses as uncertain', async () => {
  for (const [status, state] of [
    [401, 'callback_rejected'], [404, 'callback_rejected'], [307, 'callback_unknown'],
    [200, 'callback_unknown'], [408, 'callback_unknown'], [429, 'callback_unknown'], [503, 'callback_unknown'],
  ] as const) {
    const test = fixture({ callback: () => Promise.resolve(new Response(null, { status, headers: { Location: 'https://other.invalid' } })) });
    assert.equal((await test.post()).status, 200);
    await test.complete();
    assert.deepEqual(test.calls.map(({ url }) => url), [CLAIM_RPC, RETURN_URL, RESULT_RPC]);
    assert.deepEqual(test.reports.at(-1), {
      evt: 'callback_result', execution_id: JSON.parse(String(test.calls[0].init.body)).p_execution_id,
      state, http_status: status, persisted: true,
    });
  }
});

Deno.test('callback timeout is uncertain and cannot be retried even by another signed request', async () => {
  const test = fixture({ callback: (signal) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }) });
  assert.equal((await test.post()).status, 200);
  await test.complete();
  assert.equal((await test.post()).status, 409);
  assert.deepEqual(test.calls.map(({ url }) => url), [CLAIM_RPC, RETURN_URL, RESULT_RPC, CLAIM_RPC]);
  assert.equal(test.reports.at(-1)?.evt, 'callback_result');
  assert.match(JSON.stringify(test.reports.at(-1)), /"state":"callback_unknown","http_status":null/);
});

Deno.test('concurrent deliveries have one winner and no automatic egress after ambiguous storage', async () => {
  const test = fixture();
  const results = await Promise.all([test.post(), test.post()]);
  assert.deepEqual(results.map((response) => response.status).sort(), [200, 409]);
  await test.complete();
  assert.equal(test.calls.filter(({ url }) => url === RETURN_URL).length, 1);

  const unarmed = fixture({ arm: false });
  assert.equal((await unarmed.post()).status, 409);
  assert.deepEqual(unarmed.calls.map(({ url }) => url), [CLAIM_RPC]);

  const uncertain = fixture({ claimResponse: () => new Response(null, { status: 503 }) });
  assert.equal((await uncertain.post()).status, 503);
  assert.equal((await uncertain.post()).status, 409);
  assert.deepEqual(uncertain.calls.map(({ url }) => url), [CLAIM_RPC, CLAIM_RPC]);
  assert.equal(uncertain.reports.at(-1)?.evt, 'claim_unconfirmed');

  const late = fixture({ claimResponse: async () => {
    await new Promise((resolve) => setTimeout(resolve, 1150));
    return Response.json(true);
  } });
  assert.equal((await late.post()).status, 503);
  assert.deepEqual(late.calls.map(({ url }) => url), [CLAIM_RPC]);
  assert.equal(late.reports.at(-1)?.evt, 'callback_not_scheduled');
});

Deno.test('a replay after acceptance cannot use a different continuation for the same bot', async () => {
  const test = fixture();
  const body = makeBody();
  assert.equal((await test.post(body)).status, 200);
  await test.complete();
  assert.equal((await test.post(body)).status, 409);
  assert.equal((await test.post({ ...body, return_url: RETURN_URL.replace('/23456', '/23457') })).status, 409);
  assert.deepEqual(test.calls.map(({ url }) => url), [CLAIM_RPC, RETURN_URL, RESULT_RPC, CLAIM_RPC, CLAIM_RPC]);
});

Deno.test('an expired authorization or an unconfirmed RPC cannot trigger an ACK or callback', async () => {
  const expired = fixture({ claimResponse: () => Response.json(false) });
  assert.equal((await expired.post()).status, 409);
  assert.equal(expired.tasks.length, 0);

  for (const claimResponse of [
    () => Response.json(true, { status: 202 }),
    () => Response.json({ claimed: true }),
    () => Promise.reject(new Error('synthetic connection closed before response')),
  ]) {
    const test = fixture({ claimResponse });
    assert.equal((await test.post()).status, 503);
    assert.equal(test.tasks.length, 0);
    assert.deepEqual(test.calls.map(({ url }) => url), [CLAIM_RPC]);
    assert.equal(test.reports.at(-1)?.evt, 'claim_unconfirmed');
  }
});

Deno.test('does not repeat an accepted callback when recording the result fails', async () => {
  const test = fixture({ finishResponse: () => new Response(null, { status: 503 }) });
  assert.equal((await test.post()).status, 200);
  await test.complete();
  assert.equal((await test.post()).status, 409);
  assert.equal(test.calls.filter(({ url }) => url === RETURN_URL).length, 1);
  const report = test.reports.at(-1);
  assert.ok(report?.evt === 'callback_result');
  assert.equal(report.persisted, false);
});
