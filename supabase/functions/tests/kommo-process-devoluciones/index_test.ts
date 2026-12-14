const assertEquals = (actual: unknown, expected: unknown) => {
  if (!Object.is(actual, expected)) throw new Error(`assertEquals failed: ${String(actual)} !== ${String(expected)}`);
};
// supabase-js starts Realtime heartbeat timers when the mocked client is built.
// This suite exercises HTTP behavior only; those SDK timers are outside each
// test's ownership and are not a resource leak of the processor.
const test = (name: string, fn: () => void | Promise<void>) => Deno.test({ name, fn, sanitizeOps: false, sanitizeResources: false });

Deno.env.set('EDGE_FUNCTION_TEST', '1');
Deno.env.set('SUPABASE_URL', 'http://supabase.mock');
Deno.env.set('SUPABASE_ANON_KEY', 'anon-test');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-test');
Deno.env.set('KOMMO_SUBDOMAIN', 'qa-local');
Deno.env.set('KOMMO_ACCESS_TOKEN', 'synthetic');
Deno.env.set('KOMMO_BASE_URL', 'http://localhost:7777');
Deno.env.set('LOVABLE_CRON_SECRET', 'managed-test');

type Mode = 'off' | 'eligible' | 'ambiguous' | 'already' | 'stage_12' | 'stage_13' | 'closed_142' | 'closed_143' | 'unknown_stage' | 'other_pipeline' | 'uncertain' | 'stage_rejected' | 'fence' | 'persist_after' | 'config_timeout' | 'config_invalid' | 'field_verify_fail' | 'field_write_fail' | 'config_incomplete' | 'source_config_incomplete' | 'reused' | 'scheduler_busy' | 'not_admin' | 'revoked_before_patch' | 'claim_lost' | 'reconcile' | 'kommo_omits_unchecked';
let mode: Mode = 'off';
let calls: { method: string; path: string; body: string }[] = [];
let outboxWrites = 0;
let checkboxSet = false;
let schedulerStarts = 0;
let schedulerFinishes = 0;
let controlReads = 0;
const QA_OUTBOX = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const json = (value: unknown, status = 200) => Response.json(value, { status });
const PIPELINE = 12309759, ORIGEN_PERMITIDO = 95238179, DEVOLUCION = 95238183, CHECKBOX = 3914317;
const control = () => mode === 'off' ? { habilitado: false } : {
  habilitado: true, cutoff_recepcion_final: '2026-11-01T00:00:00Z', pipeline_id: PIPELINE, stage_id: DEVOLUCION, stage_ids_origen_permitidos: [ORIGEN_PERMITIDO],
};
const remotePatches = (custom: boolean) => calls.filter((x) => x.method === 'PATCH' && x.path.startsWith('localhost:7777') && x.body.includes('custom_fields_values') === custom);

globalThis.fetch = async (input: string | URL | Request, init: any = {}) => {
  const url = new URL(String(input)); const method = String(init.method ?? 'GET').toUpperCase();
  const body = typeof init.body === 'string' ? init.body : '';
  calls.push({ method, path: `${url.host}${url.pathname}${url.search}`, body });
  if (url.host === 'supabase.mock') {
    if (url.pathname === '/auth/v1/user') return new Headers(init.headers).get('Authorization')?.includes('manual-token')
      ? json({ id: 'user-1' }) : json({ message: 'unauthenticated' }, 401);
    if (url.pathname.includes('/rpc/has_role')) return json(mode !== 'not_admin');
    if (url.pathname.includes('/rpc/has_permission')) return json(true);
    if (url.pathname.includes('/rpc/recuperar_claims_devolucion') || url.pathname.includes('/rpc/recuperar_claim_devolucion_exacto')) return json(0);
    if (url.pathname.includes('/rpc/claim_kommo_devolucion_reconciliacion')) return json(mode === 'reconcile'
      ? { id: 'outbox-1', numero_contrato: 'QA-1', kommo_lead_id: 77, recepcion_final_at: '2026-11-02T00:00:00Z', claim_generation: 2 } : null);
    if (url.pathname.includes('/rpc/iniciar_kommo_devolucion_scheduler_run')) { schedulerStarts++; return json(mode === 'scheduler_busy' ? null : { run_id: 'run-1' }); }
    if (url.pathname.includes('/rpc/finalizar_kommo_devolucion_scheduler_run')) { schedulerFinishes++; return json(true); }
    if (url.pathname.includes('/rpc/claim_kommo_devolucion_outbox')) return !['off', 'config_timeout', 'config_incomplete'].includes(mode)
      ? json({ id: 'outbox-1', numero_contrato: 'QA-1', kommo_lead_id: 77, recepcion_final_at: '2026-11-02T00:00:00Z', claim_generation: 1 }) : json(null);
    if (url.pathname === '/rest/v1/app_internal_config') {
      if (mode === 'config_timeout' && url.search.includes('kommo_devolucion_automatica')) throw new DOMException('timeout', 'AbortError');
      if (url.search.includes('key=eq.kommo_devolucion_automatica')) {
        controlReads++;
        const value = mode === 'revoked_before_patch' && controlReads >= 4 ? { habilitado: false } : { ...control(), agradecimiento_field_id: CHECKBOX };
        return json({ value });
      }
      return url.search.includes('kommo_cron_token') ? json({ value: 'cron-ok' })
        : json([
          { key: 'kommo_devolucion_automatica', value: mode === 'config_incomplete' ? { ...control(), agradecimiento_field_id: null } : mode === 'source_config_incomplete' ? { ...control(), stage_ids_origen_permitidos: [], agradecimiento_field_id: CHECKBOX } : mode === 'config_invalid' ? { ...control(), cutoff_recepcion_final: 'invalid', agradecimiento_field_id: CHECKBOX } : { ...control(), agradecimiento_field_id: CHECKBOX } },
          { key: 'kommo_devolucion_scheduler', value: { habilitado: true } },
        ]);
    }
    if (url.pathname === '/rest/v1/kommo_devolucion_outbox' && method === 'GET') return json(mode === 'claim_lost' ? null : { id: 'outbox-1' });
    if (url.pathname === '/rest/v1/alquileres') return json(mode === 'ambiguous' || mode === 'reused' ? [{ numero_contrato: 'OTRO' }] : [{ numero_contrato: 'QA-1' }]);
    if (url.pathname === '/rest/v1/kommo_envios') return json([]);
    if (url.pathname === '/rest/v1/kommo_devolucion_outbox' && method === 'PATCH') {
      outboxWrites++;
      if (mode === 'fence' && outboxWrites === 1) return json([], 200);
      if (mode === 'persist_after' && outboxWrites === 2) return json([], 200);
      return json([{ id: 'outbox-1' }]);
    }
  }
  if (url.host === 'localhost:7777') {
    if (method === 'PATCH') {
      if (body.includes('custom_fields_values')) {
        if (mode === 'field_write_fail') return new Response('field failed', { status: 500 });
        checkboxSet = !body.includes('"value":false');
        return new Response(null, { status: 204 });
      }
      if (mode === 'uncertain') return new Response('lost', { status: 500 });
      if (mode === 'stage_rejected') return new Response('rejected', { status: 400 });
      return new Response(null, { status: 204 });
    }
    const stage = mode === 'already' || (remotePatches(false).length && mode !== 'stage_rejected') ? DEVOLUCION : mode === 'stage_12' ? 95236771 : mode === 'stage_13' ? 95238187 : mode === 'closed_142' ? 142 : mode === 'closed_143' ? 143 : mode === 'unknown_stage' ? 999 : ORIGEN_PERMITIDO;
    return json({ id: 77, pipeline_id: mode === 'other_pipeline' ? PIPELINE + 1 : PIPELINE, status_id: stage, custom_fields_values: mode === 'kommo_omits_unchecked' && !checkboxSet ? null : [{ field_id: CHECKBOX, values: [{ value: mode === 'field_verify_fail' ? false : checkboxSet }] }] });
  }
  throw new Error(`unexpected network request: ${url}`);
};

const { handleKommoProcessDevoluciones } = await import('../../kommo-process-devoluciones/index.ts');
const request = (headers: HeadersInit = {}, body?: unknown) => new Request('http://function.mock', { method: 'POST', headers, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });
const run = async (next: Mode, headers: HeadersInit = {}, body?: unknown) => {
  mode = next; calls = []; outboxWrites = 0; checkboxSet = false; schedulerStarts = 0; schedulerFinishes = 0; controlReads = 0;
  const response = await handleKommoProcessDevoluciones(request(headers, body));
  if (response.status >= 500) console.log(JSON.stringify({ mode, status: response.status, body: await response.clone().text(), calls }));
  return response;
};

test('HTTP: no auth and absent/invalid cron reject', async () => {
  assertEquals((await run('off')).status, 401);
  assertEquals((await run('off', { 'x-cron-token': 'bad' })).status, 401);
});
test('HTTP: deployment cron contract reaches handler, but a caller with only gateway credentials is blocked', async () => {
  // In hosted Supabase, verify_jwt=true admits this secret apikey at the
  // gateway. The function still requires the independent Vault-backed cron
  // token, so possession of an API key alone cannot run the worker.
  assertEquals((await run('off', { apikey: 'vault-secret-key' })).status, 401);
  const r = await run('off', { apikey: 'vault-secret-key', 'x-cron-token': 'cron-ok' });
  assertEquals(r.status, 200); assertEquals((await r.json()).enabled, false);
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7777')), false);
});
test('HTTP: managed schedule authenticates without legacy token and stays inert while off', async () => {
  const r = await run('off', { Authorization: 'Bearer managed-test' });
  assertEquals(r.status, 200); assertEquals((await r.json()).enabled, false);
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7777')), false);
});
test('HTTP: configuration timeout, incomplete field, or missing source rule fail closed', async () => {
  assertEquals((await run('config_timeout', { Authorization: 'Bearer manual-token' })).status, 503);
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7777')), false);
  assertEquals((await run('config_incomplete', { 'x-cron-token': 'cron-ok' })).status, 503);
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7777')), false);
  assertEquals((await run('source_config_incomplete', { 'x-cron-token': 'cron-ok' })).status, 503);
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7777')), false);
  assertEquals((await run('config_invalid', { 'x-cron-token': 'cron-ok' })).status, 503);
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7777')), false);
});
test('HTTP: eligible cron sets and verifies checkbox before exactly one stage PATCH', async () => {
  const r = await run('eligible', { 'x-cron-token': 'cron-ok' });
  assertEquals(r.status, 200); assertEquals((await r.json()).processed, 1);
  assertEquals(remotePatches(true).length, 2); assertEquals(remotePatches(false).length, 1);
  assertEquals(outboxWrites, 2);
});
test('HTTP: Kommo omitting an unchecked checkbox counts as cleared and moves the stage once', async () => {
  const r = await run('kommo_omits_unchecked', { 'x-cron-token': 'cron-ok' });
  assertEquals(r.status, 200); assertEquals((await r.json()).processed, 1);
  assertEquals(remotePatches(true).length, 2); assertEquals(remotePatches(false).length, 1);
});
test('HTTP: checkbox write or verification failure never moves the stage', async () => {
  for (const next of ['field_write_fail', 'field_verify_fail'] as const) {
    assertEquals((await run(next, { 'x-cron-token': 'cron-ok' })).status, 500);
    assertEquals(remotePatches(false).length, 0);
  }
});
test('HTTP: already-destination lead has zero PATCH and no claimed WhatsApp delivery', async () => {
  const r = await run('already', { Authorization: 'Bearer manual-token' });
  assertEquals(r.status, 200); assertEquals(remotePatches(true).length, 0); assertEquals(remotePatches(false).length, 0);
});
test('HTTP: stages 12, 13, closures, unknown, and other pipeline are manual review without checkbox or stage PATCH', async () => {
  for (const next of ['stage_12', 'stage_13', 'closed_142', 'closed_143', 'unknown_stage', 'other_pipeline'] as const) {
    const r = await run(next, { Authorization: 'Bearer manual-token' });
    assertEquals(r.status, 200); assertEquals((await r.json()).review, true);
    assertEquals(remotePatches(true).length, 0); assertEquals(remotePatches(false).length, 0);
    assertEquals(outboxWrites, 1);
  }
});
test('HTTP: uncertain stage PATCH reconciles with GET and never repeats stage PATCH', async () => {
  const r = await run('uncertain', { Authorization: 'Bearer manual-token' });
  assertEquals(r.status, 200); assertEquals(remotePatches(false).length, 1);
  assertEquals(calls.filter((x) => x.method === 'GET' && x.path.startsWith('localhost:7777')).length, 4);
});
test('HTTP: confirmed stage rejection clears the checkbox and can be retried without duplicate stage PATCH', async () => {
  const r = await run('stage_rejected', { 'x-cron-token': 'cron-ok' });
  assertEquals(r.status, 500);
  assertEquals(remotePatches(false).length, 1);
  assertEquals(remotePatches(true).length, 3); // reset, authorize, compensating reset
  assertEquals(checkboxSet, false);
});
test('HTTP: scheduler lease is audited and a busy worker performs no Kommo call', async () => {
  const done = await run('eligible', { 'x-cron-token': 'cron-ok' });
  assertEquals(done.status, 200); assertEquals(schedulerStarts, 1); assertEquals(schedulerFinishes, 1);
  const busy = await run('scheduler_busy', { 'x-cron-token': 'cron-ok' });
  assertEquals(busy.status, 200); assertEquals((await busy.json()).scheduler, 'busy');
  assertEquals(schedulerStarts, 1); assertEquals(schedulerFinishes, 0);
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7777')), false);
});
test('HTTP: ambiguous or reused Lead is review and cannot reauthorize', async () => {
  for (const next of ['ambiguous', 'reused'] as const) {
    const r = await run(next, { 'x-cron-token': 'cron-ok' });
    assertEquals(r.status, 200); assertEquals((await r.json()).review, true);
    assertEquals(calls.some((x) => x.path.startsWith('localhost:7777')), false);
  }
});
test('HTTP: lost fence and post-PATCH persistence error never report success', async () => {
  assertEquals((await run('fence', { Authorization: 'Bearer manual-token' })).status, 500);
  assertEquals(remotePatches(false).length, 0);
  assertEquals((await run('persist_after', { Authorization: 'Bearer manual-token' })).status, 500);
  assertEquals(remotePatches(false).length, 1);
});
test('HTTP: exact admin QA claims only its outbox and never runs global recovery', async () => {
  const r = await run('eligible', { Authorization: 'Bearer manual-token' }, { outbox_id: QA_OUTBOX });
  assertEquals(r.status, 200); assertEquals((await r.json()).processed, 1);
  const exact = calls.find((x) => x.path.includes('/rpc/claim_kommo_devolucion_outbox_exacto'));
  assertEquals(Boolean(exact?.body.includes(QA_OUTBOX)), true);
  assertEquals(calls.some((x) => x.path.includes('/rpc/recuperar_claims_devolucion')), false);
  const recovery = calls.find((x) => x.path.includes('/rpc/recuperar_claim_devolucion_exacto'));
  assertEquals(Boolean(recovery?.body.includes(QA_OUTBOX)), true);
});
test('HTTP: exact QA rejects cron targeting, invalid bodies and non-admin operators before Kommo', async () => {
  assertEquals((await run('eligible', { 'x-cron-token': 'cron-ok' }, { outbox_id: QA_OUTBOX })).status, 400);
  assertEquals((await run('eligible', { Authorization: 'Bearer manual-token' }, '{bad')).status, 400);
  assertEquals((await run('eligible', { Authorization: 'Bearer manual-token' }, { outbox_id: QA_OUTBOX, otro: true })).status, 400);
  assertEquals((await run('not_admin', { Authorization: 'Bearer manual-token' }, { outbox_id: QA_OUTBOX })).status, 403);
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7777')), false);
});
test('HTTP: kill switch immediately before stage PATCH prevents it and removes authorization', async () => {
  const r = await run('revoked_before_patch', { Authorization: 'Bearer manual-token' }, { outbox_id: QA_OUTBOX });
  assertEquals(r.status, 200); assertEquals((await r.json()).enabled, false);
  assertEquals(remotePatches(false).length, 0);
  assertEquals(checkboxSet, false);
});
test('HTTP: lost claim immediately before remote effect prevents the stage PATCH', async () => {
  const r = await run('claim_lost', { Authorization: 'Bearer manual-token' }, { outbox_id: QA_OUTBOX });
  assertEquals(r.status, 500); assertEquals(remotePatches(false).length, 0);
  assertEquals((await r.json()).message.includes('cambió de propietario'), true);
});
test('HTTP: stale reconciliation owns its fence and clears authorization when stage is not confirmed', async () => {
  const r = await run('reconcile', { Authorization: 'Bearer manual-token' }, { outbox_id: QA_OUTBOX });
  assertEquals(r.status, 200); assertEquals((await r.json()).reconciled, true);
  assertEquals(remotePatches(false).length, 0); assertEquals(remotePatches(true).length, 1);
  assertEquals(checkboxSet, false);
});
