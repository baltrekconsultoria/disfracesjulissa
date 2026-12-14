const assert = (ok: unknown, label: string) => { if (!ok) throw new Error(`FAIL ${label}`); };
const assertEquals = (actual: unknown, expected: unknown, label = 'value') => { if (!Object.is(actual, expected)) throw new Error(`FAIL ${label}: ${String(actual)} !== ${String(expected)}`); };
const test = (name: string, fn: () => void | Promise<void>) => Deno.test({ name, fn, sanitizeOps: false, sanitizeResources: false });

Deno.env.set('EDGE_FUNCTION_TEST', '1');
Deno.env.set('SUPABASE_URL', 'http://supabase.mock');
Deno.env.set('SUPABASE_ANON_KEY', 'anon-test');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-test');
Deno.env.set('KOMMO_SUBDOMAIN', 'qa-local');
Deno.env.set('KOMMO_ACCESS_TOKEN', 'synthetic');
Deno.env.set('KOMMO_BASE_URL', 'http://localhost:7778');
Deno.env.set('LOVABLE_CRON_SECRET', 'managed-test');

type Mode = 'off' | 'qa_success' | 'qa_revoked' | 'qa_baja' | 'qa_consent_revoked' | 'qa_omitted' | 'qa_phone_changed' | 'scheduler_off' | 'qa_500' | 'qa_persist_fail' | 'operative' | 'operative_template_unapproved' | 'response' | 'response_queue' | 'response_queue_404' | 'response_window_expired' | 'qa_switched_template';
const ACTOR = '11111111-1111-4111-8111-111111111111';
const OUTBOX = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SOLICITUD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CONTACT = 77698459, LEAD = 63399999;
let mode: Mode = 'off';
let calls: { method: string; path: string; body: string }[] = [];
let configReads = 0, botPosts = 0, consumeCalls = 0;
let created = false;
let request: any = null;
let secondRequest: any = null;
let ventanaFija = '';
let reviewMarks = 0;
let leadFields: Record<number, string | null> = {};
let secondLeadFields: Record<number, string | null> = {};
const json = (value: unknown, status = 200) => Response.json(value, { status });
const control = () => ({
  habilitado: true, modo: mode === 'operative' || mode === 'operative_template_unapproved' ? 'operativo' : 'qa',
  inicio_at: '2026-12-13T00:00:00Z', actor_id: ACTOR, registro_automatico: false, vigencia_horas: 48,
  ...(mode === 'operative' || mode === 'operative_template_unapproved'
    ? { plantilla_waba_id: 145931, fuente_whatsapp_id: 31554 }
    : { outbox_qa_id: OUTBOX, contactos_qa: [CONTACT], whatsapp_ventana_hasta: ventanaFija }),
});

globalThis.fetch = async (input: string | URL | Request, init: any = {}) => {
  const url = new URL(String(input)); const method = String(init.method ?? 'GET').toUpperCase();
  const body = typeof init.body === 'string' ? init.body : '';
  calls.push({ method, path: `${url.host}${url.pathname}${url.search}`, body });
  if (url.host === 'supabase.mock') {
    if (url.pathname === '/auth/v1/user') return new Headers(init.headers).get('Authorization')?.includes('manual-token') ? json({ id: 'user-1' }) : json({ message: 'unauthenticated' }, 401);
    if (url.pathname.includes('/rpc/has_role')) return json(true);
    if (url.pathname === '/rest/v1/app_internal_config') {
      if (url.search.includes('kommo_cron_token')) return json({ value: 'cron-ok' });
      if (url.search.includes('kommo_cumpleanos_scheduler')) return json({ value: { habilitado: mode !== 'scheduler_off', cron: '51 * * * *' } });
      configReads++;
      const revoked = mode === 'qa_revoked' && configReads >= 4;
      if (mode === 'qa_switched_template' && configReads >= 2) {
        const { whatsapp_ventana_hasta: _ventana, ...rest } = control() as Record<string, unknown>;
        return json({ value: { ...rest, plantilla_waba_id: 145931, fuente_whatsapp_id: 31554 } });
      }
      return json({ value: revoked || mode === 'off' ? { habilitado: false } : control() });
    }
    if (url.pathname === '/rest/v1/cumpleanos_solicitudes') {
      if (url.search.includes('vence_at=lte.')) return json([]);
      const rows = mode === 'response_queue' || mode === 'response_queue_404' ? [request, secondRequest].filter((x) => x?.estado === 'bot_iniciado')
        : request?.estado === 'bot_iniciado' ? [request] : [];
      return json(rows);
    }
    if (url.pathname === '/rest/v1/contratos') return json({ cliente_id: 'client-1' });
    if (url.pathname === '/rest/v1/clientes') return json({ kommo_contact_id: CONTACT, telefono: '+51916533047', activo: true });
    if (url.pathname.includes('/rpc/cumpleanos_devolucion_siguiente')) {
      const args = JSON.parse(body);
      if (mode === 'qa_success' || mode === 'qa_revoked' || mode === 'qa_500') assertEquals(args.p_outbox, OUTBOX, 'QA selection exact outbox');
      if (mode === 'operative' || mode === 'operative_template_unapproved') assertEquals(args.p_outbox, null, 'operative selection has no QA outbox');
      return json(created || mode === 'response' || mode === 'off' ? null : { id: OUTBOX, numero_contrato: 'QA-V3-NEW', kommo_lead_id: LEAD, recepcion_final_at: '2026-12-13T01:00:00Z' });
    }
    if (url.pathname.includes('/rpc/cumpleanos_solicitud_desde_devolucion')) {
      created = true;
      request = { id: SOLICITUD, cliente_id: 'client-1', kommo_contact_id: CONTACT, kommo_lead_id: LEAD, estado: 'preparada', vence_at: '2099-01-01T00:00:00Z', bot_iniciado_at: null, outbox_id: OUTBOX };
      return json({ ok: true, id: SOLICITUD, kommo_contact_id: CONTACT, kommo_lead_id: LEAD });
    }
    if (url.pathname.includes('/rpc/cumpleanos_marcar_revision')) {
      reviewMarks++;
      const args = JSON.parse(body);
      if (args.p_id === 'dddddddd-dddd-4ddd-8ddd-dddddddddddd') secondRequest.ultima_revision_at = args.p_at;
      else request.ultima_revision_at = args.p_at;
      return json(true);
    }
    if (url.pathname.includes('/rpc/cumpleanos_solicitud_autorizar_bot')) {
      const args = JSON.parse(body);
      assertEquals(args.p_telefono_verificado, '+51916533047', 'exact verified phone reaches final fence');
      assert(args.p_control, 'automatic control reaches final fence');
      const code = mode === 'qa_revoked' ? 'alcance_revocado'
        : mode === 'qa_baja' ? 'baja'
        : mode === 'qa_consent_revoked' ? 'consentimiento_revocado'
        : mode === 'qa_omitted' ? 'omitida_sin_reingreso'
        : mode === 'qa_phone_changed' ? 'telefono_no_coincide' : null;
      if (code) {
        request.estado = 'cancelada';
        return json({ ok: false, code, estado: 'cancelada' });
      }
      assertEquals(request.estado, 'preparada', 'only a prepared request can be fenced');
      request.estado = 'bot_iniciado';
      request.bot_iniciado_at = new Date().toISOString();
      return json({ ok: true, estado: 'bot_iniciado' });
    }
    if (url.pathname.includes('/rpc/cumpleanos_solicitud_transicion')) {
      const args = JSON.parse(body);
      if (mode === 'qa_persist_fail' && args.p_resultado?.lanzamiento) return json({ message: 'synthetic persistence failure' }, 500);
      const target = secondRequest && args.p_id === secondRequest.id ? secondRequest : request;
      assert(args.p_desde.includes(target.estado), 'CAS source state');
      target.estado = args.p_hacia;
      if (args.p_hacia === 'bot_iniciado' && !target.bot_iniciado_at) target.bot_iniciado_at = new Date().toISOString();
      return json({ ok: true });
    }
    if (url.pathname.includes('/rpc/cumpleanos_solicitud_consumir')) { consumeCalls++; return json({ ok: true }); }
  }
  if (url.host === 'localhost:7778') {
    if (url.pathname === '/api/v4/chats/templates/145931') return json({
      id: 145931, type: 'waba', waba_category: 'MARKETING', waba_language: 'es',
      _embedded: { reviews: [{ source_id: 31554, status: mode === 'operative_template_unapproved' ? 'pending' : 'approved' }] },
    });
    if (url.pathname === `/api/v4/bots/209417/run`) {
      botPosts++;
      return mode === 'qa_500' ? new Response('simulated 500', { status: 500 }) : new Response('', { status: 202 });
    }
    if (url.pathname === `/api/v4/contacts/${CONTACT}`) return json({ id: CONTACT, custom_fields_values: [{ field_code: 'PHONE', values: [{ value: '+51916533047' }] }] });
    if (url.pathname === `/api/v4/leads/${LEAD}` || url.pathname === `/api/v4/leads/${LEAD + 1}`) {
      const second = url.pathname === `/api/v4/leads/${LEAD + 1}`;
      if (mode === 'response_queue_404' && !second) return json({ title: 'not found' }, 404);
      const fields = second ? secondLeadFields : leadFields;
      if (method === 'PATCH') {
        const patch = JSON.parse(body);
        for (const field of patch.custom_fields_values ?? []) fields[Number(field.field_id)] = field.values?.[0]?.value == null ? null : String(field.values[0].value);
        return new Response(null, { status: 204 });
      }
      return json({ id: second ? LEAD + 1 : LEAD, custom_fields_values: Object.entries(fields).map(([field_id, value]) => ({ field_id: Number(field_id), values: value == null ? [] : [{ value }] })), _embedded: { contacts: [{ id: CONTACT, is_main: true }] } });
    }
  }
  throw new Error(`unexpected request ${url}`);
};

const { handleKommoCumpleanosAuto } = await import('../../kommo-cumpleanos-auto/index.ts');
const run = async (next: Mode, internal = false, managed = false) => {
  ventanaFija = new Date(Date.now() + (next === 'response_window_expired' ? -3600000 : 3600000)).toISOString();
  mode = next; calls = []; configReads = 0; botPosts = 0; consumeCalls = 0; created = false; request = null; secondRequest = null; reviewMarks = 0; leadFields = {}; secondLeadFields = {};
  if (next === 'response' || next === 'response_window_expired') {
    created = true;
    request = { id: SOLICITUD, cliente_id: 'client-1', kommo_contact_id: CONTACT, kommo_lead_id: LEAD, estado: 'bot_iniciado', vence_at: '2099-01-01T00:00:00Z', bot_iniciado_at: '2026-12-13T01:00:00Z', outbox_id: OUTBOX };
    leadFields = { 3914877: SOLICITUD, 3914879: '15/08', 3914881: SOLICITUD };
  }
  if (next === 'response_queue' || next === 'response_queue_404') {
    created = true;
    request = { id: SOLICITUD, cliente_id: 'client-1', kommo_contact_id: CONTACT, kommo_lead_id: LEAD, estado: 'bot_iniciado', vence_at: '2099-01-01T00:00:00Z', bot_iniciado_at: '2026-12-13T01:00:00Z', outbox_id: OUTBOX };
    secondRequest = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', cliente_id: 'client-1', kommo_contact_id: CONTACT, kommo_lead_id: LEAD + 1, estado: 'bot_iniciado', vence_at: '2099-01-01T00:00:00Z', bot_iniciado_at: '2026-12-13T02:00:00Z', outbox_id: OUTBOX };
    leadFields = { 3914877: SOLICITUD, 3914879: '', 3914881: SOLICITUD };
    secondLeadFields = { 3914877: secondRequest.id, 3914879: '05/10', 3914881: secondRequest.id };
  }
  const response = await handleKommoCumpleanosAuto(new Request('http://function.mock', {
    method: 'POST', headers: managed ? { Authorization: 'Bearer managed-test' } : internal ? { 'x-cron-token': 'cron-ok' } : { Authorization: 'Bearer manual-token' },
  }));
  return { response, body: await response.json() };
};

test('auto: off configuration performs no Kommo call', async () => {
  const { response, body } = await run('off');
  assertEquals(response.status, 200);
  assertEquals(body.activo, false);
  assertEquals(botPosts, 0, 'no launch while off');
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7778')), false, 'no Kommo reads or writes while off');
});

test('auto: QA exact scope creates at most one request and one accepted launch', async () => {
  const { response, body } = await run('qa_success');
  assertEquals(response.status, 200); assertEquals(body.nueva, 'bot_lanzado'); assertEquals(body.modo, 'qa');
  assertEquals(botPosts, 1, 'one Salesbot POST');
  assertEquals(request.outbox_id, OUTBOX, 'request bound to QA outbox');
  assert(calls.some((x) => x.path.includes('cumpleanos_solicitudes') && x.path.includes(`outbox_id=eq.${OUTBOX}`)), 'response and expiry queries scoped to exact QA outbox');
});

test('auto: operative mode does not require QA list and launches only for selected new return', async () => {
  const { body } = await run('operative');
  assertEquals(body.modo, 'operativo'); assertEquals(body.nueva, 'bot_lanzado'); assertEquals(botPosts, 1);
});

test('auto: final kill switch cancels fenced request without Salesbot POST', async () => {
  const { response, body } = await run('qa_revoked');
  assertEquals(response.status, 200); assertEquals(body.nueva, 'alcance_revocado');
  assertEquals(botPosts, 0, 'zero launch after revocation'); assertEquals(request.estado, 'cancelada');
});

test('auto: HTTP 500 stays uncertain and a later invocation never relaunches', async () => {
  const first = await run('qa_500');
  assertEquals(first.body.nueva, 'lanzamiento_incierto'); assertEquals(botPosts, 1); assertEquals(request.estado, 'bot_iniciado');
  // Preserve the fenced request and created marker; only reset telemetry for the second real handler run.
  calls = []; configReads = 0; botPosts = 0;
  const secondResponse = await handleKommoCumpleanosAuto(new Request('http://function.mock', { method: 'POST', headers: { Authorization: 'Bearer manual-token' } }));
  const second = await secondResponse.json();
  assertEquals(second.nueva, 'sin_devolucion_elegible'); assertEquals(botPosts, 0, 'uncertain result is never retried');
});

test('auto: valid date becomes candidate only, never consumes birthday automatically', async () => {
  const { body } = await run('response');
  assertEquals(body.respuesta, 'candidata_revision_admin'); assertEquals(request.estado, 'respuesta_candidata');
  assertEquals(consumeCalls, 0, 'no automatic birthday write'); assertEquals(botPosts, 0);
});

test('auto: approved template is mandatory in operative mode', async () => {
  const { body } = await run('operative_template_unapproved');
  assertEquals(body.nueva, 'mensajeria_no_vigente'); assertEquals(botPosts, 0);
  assertEquals(request, null); assertEquals(created, false);
});

test('auto: accepted launch followed by persistence failure never becomes rejected', async () => {
  const { response, body } = await run('qa_persist_fail');
  assertEquals(response.status, 500); assertEquals(body.code, 'interno');
  assertEquals(botPosts, 1); assertEquals(request.estado, 'bot_iniciado');
});

test('auto: expired QA window still captures an existing response without another launch', async () => {
  const { body } = await run('response_window_expired');
  assertEquals(body.respuesta, 'candidata_revision_admin'); assertEquals(request.estado, 'respuesta_candidata');
  assertEquals(botPosts, 0);
});

test('auto: a failing first request does not block the next valid response', async () => {
  const { response, body } = await run('response_queue_404');
  assertEquals(response.status, 200); assertEquals(body.errores_respuesta, 1);
  assertEquals(request.estado, 'bot_iniciado'); assertEquals(secondRequest.estado, 'respuesta_candidata');
  assertEquals(reviewMarks, 1);
});

test('auto: changing messaging during a run cancels before launch', async () => {
  const { body } = await run('qa_switched_template');
  assertEquals(botPosts, 0); assertEquals(body.nueva, 'alcance_revocado');
});

test('auto: an empty first response does not block the next valid response', async () => {
  const { body } = await run('response_queue');
  assertEquals(body.respuestas_revisadas, 2); assertEquals(body.respuesta, 'candidata_revision_admin');
  assertEquals(request.estado, 'bot_iniciado'); assertEquals(secondRequest.estado, 'respuesta_candidata');
  assertEquals(reviewMarks, 1); assertEquals(botPosts, 0);
});

test('auto: BAJA at the final fence cancels without Salesbot POST', async () => {
  const { body } = await run('qa_baja');
  assertEquals(body.nueva, 'baja'); assertEquals(botPosts, 0); assertEquals(request.estado, 'cancelada');
});

test('auto: revoked consent at the final fence cancels without Salesbot POST', async () => {
  const { body } = await run('qa_consent_revoked');
  assertEquals(body.nueva, 'consentimiento_revocado'); assertEquals(botPosts, 0); assertEquals(request.estado, 'cancelada');
});

test('auto: OMITIR without later express opt-in blocks a future launch', async () => {
  const { body } = await run('qa_omitted');
  assertEquals(body.nueva, 'omitida_sin_reingreso'); assertEquals(botPosts, 0); assertEquals(request.estado, 'cancelada');
});

test('auto: changed verified phone cannot reuse the authorized number', async () => {
  const { body } = await run('qa_phone_changed');
  assertEquals(body.nueva, 'telefono_no_coincide'); assertEquals(botPosts, 0); assertEquals(request.estado, 'cancelada');
});

test('auto: internal scheduler off performs no processing or Kommo call', async () => {
  const { body } = await run('scheduler_off', true);
  assertEquals(body.programacion, 'apagada'); assertEquals(botPosts, 0);
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7778')), false, 'scheduler off stops before Kommo');
});

test('auto: managed scheduler authentication is accepted while processing stays off', async () => {
  const { body } = await run('scheduler_off', false, true);
  assertEquals(body.programacion, 'apagada'); assertEquals(botPosts, 0);
  assertEquals(calls.some((x) => x.path.startsWith('localhost:7778')), false, 'managed auth never bypasses scheduler OFF');
});
