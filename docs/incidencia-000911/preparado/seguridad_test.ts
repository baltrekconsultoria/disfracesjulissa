// Pruebas de seguridad de kommo-process-devoluciones con verify_jwt=false (incidencia 000911).
// PREPARADO, SIN INSTALAR: al autorizarse la corrección se mueve a
// supabase/functions/tests/kommo-process-devoluciones/seguridad_test.ts (ajustando el import).
// Con la pasarela sin verificación de JWT, toda la protección recae en la función: estas
// pruebas fijan que un rechazo no produce ningún efecto y que no hay ejecuciones duplicadas.
const eq = (actual: unknown, expected: unknown, what = '') => {
  if (!Object.is(actual, expected)) throw new Error(`${what} esperado ${String(expected)}, obtenido ${String(actual)}`);
};
const test = (name: string, fn: () => void | Promise<void>) => Deno.test({ name, fn, sanitizeOps: false, sanitizeResources: false });

Deno.env.set('EDGE_FUNCTION_TEST', '1');
Deno.env.set('SUPABASE_URL', 'http://supabase.mock');
Deno.env.set('SUPABASE_ANON_KEY', 'anon-test');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-test');
Deno.env.set('KOMMO_SUBDOMAIN', 'qa-local');
Deno.env.set('KOMMO_ACCESS_TOKEN', 'synthetic');
Deno.env.set('KOMMO_BASE_URL', 'http://localhost:7777');
const MANAGED = 'managed-test-secret';
Deno.env.set('LOVABLE_CRON_SECRET', MANAGED);
Deno.env.delete('LOVABLE_CRON_SECRET_PREVIOUS');

const PIPELINE = 111, ORIGEN = 222, DEVOLUCION = 333, CHECKBOX = 444;
const CONTROL = { habilitado: true, cutoff_recepcion_final: '2026-11-01T00:00:00Z', pipeline_id: PIPELINE, stage_id: DEVOLUCION, stage_ids_origen_permitidos: [ORIGEN], agradecimiento_field_id: CHECKBOX };
const ROW = { id: 'outbox-1', numero_contrato: 'QA-1', kommo_lead_id: 77, recepcion_final_at: '2026-11-02T00:00:00Z', claim_generation: 1 };

type Call = { method: string; path: string; body: string };
let calls: Call[] = [];
const s = { leaseBusy: false, claimed: false, stageMoved: false, checkbox: false, isAdmin: false, hasPermission: false, legacyToken: 'cron-ok' as string | null, starts: 0, outboxWrites: 0 };
const reset = (over: Partial<typeof s> = {}) => {
  calls = [];
  Object.assign(s, { leaseBusy: false, claimed: false, stageMoved: false, checkbox: false, isAdmin: false, hasPermission: false, legacyToken: 'cron-ok', starts: 0, outboxWrites: 0 }, over);
};
const json = (value: unknown, status = 200) => Response.json(value, { status });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

globalThis.fetch = async (input: string | URL | Request, init: any = {}) => {
  const url = new URL(String(input)); const method = String(init.method ?? 'GET').toUpperCase();
  const body = typeof init.body === 'string' ? init.body : '';
  calls.push({ method, path: `${url.host}${url.pathname}${url.search}`, body });
  if (url.host === 'supabase.mock') {
    if (url.pathname === '/auth/v1/user') return new Headers(init.headers).get('Authorization') === 'Bearer user-session' ? json({ id: 'user-1' }) : json({ message: 'invalid JWT' }, 401);
    if (url.pathname.includes('/rpc/has_role')) return json(s.isAdmin);
    if (url.pathname.includes('/rpc/has_permission')) return json(s.hasPermission);
    if (url.pathname.includes('/rpc/recuperar_claim')) return json(0);
    if (url.pathname.includes('/rpc/claim_kommo_devolucion_reconciliacion')) return json(null);
    if (url.pathname.includes('/rpc/iniciar_kommo_devolucion_scheduler_run')) { if (s.leaseBusy) return json(null); s.leaseBusy = true; s.starts++; return json({ run_id: `run-${s.starts}` }); }
    if (url.pathname.includes('/rpc/finalizar_kommo_devolucion_scheduler_run')) { s.leaseBusy = false; return json(true); }
    if (url.pathname.includes('/rpc/claim_kommo_devolucion_outbox')) { if (s.claimed) return json(null); s.claimed = true; return json(ROW); }
    if (url.pathname === '/rest/v1/app_internal_config') {
      if (url.search.includes('key=eq.kommo_cron_token')) return s.legacyToken === null ? json([]) : json({ value: s.legacyToken });
      if (url.search.includes('key=eq.kommo_devolucion_automatica')) return json({ value: CONTROL });
      return json([{ key: 'kommo_devolucion_automatica', value: CONTROL }, { key: 'kommo_devolucion_scheduler', value: { habilitado: true } }]);
    }
    if (url.pathname === '/rest/v1/kommo_devolucion_outbox' && method === 'GET') return json({ id: 'outbox-1' });
    if (url.pathname === '/rest/v1/alquileres') return json([{ numero_contrato: 'QA-1' }]);
    if (url.pathname === '/rest/v1/kommo_envios') return json([]);
    if (url.pathname === '/rest/v1/kommo_devolucion_outbox' && method === 'PATCH') { s.outboxWrites++; return json([{ id: 'outbox-1' }]); }
  }
  if (url.host === 'localhost:7777') {
    if (method === 'PATCH') {
      if (body.includes('custom_fields_values')) { s.checkbox = !body.includes('"value":false'); return new Response(null, { status: 204 }); }
      await pause(25); s.stageMoved = true; return new Response(null, { status: 204 });
    }
    return json({ id: 77, pipeline_id: PIPELINE, status_id: s.stageMoved ? DEVOLUCION : ORIGEN, custom_fields_values: [{ field_id: CHECKBOX, values: [{ value: s.checkbox }] }] });
  }
  throw new Error(`unexpected network request: ${url}`);
};

const { handleKommoProcessDevoluciones } = await import('../../../supabase/functions/kommo-process-devoluciones/index.ts');
const call = (headers: HeadersInit = {}, body?: unknown, method = 'POST', url = 'http://function.mock') =>
  handleKommoProcessDevoluciones(new Request(url, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));

// Un rechazo solo puede haber consultado identidad y permisos; nada más.
const SOLO_AUTENTICACION = (c: Call) => c.path.includes('/auth/v1/user') || c.path.includes('/rpc/has_role') || c.path.includes('/rpc/has_permission') || c.path.includes('key=eq.kommo_cron_token');
const sinEfectos = (what: string) => {
  const extra = calls.filter((c) => !SOLO_AUTENTICACION(c));
  if (extra.length) throw new Error(`${what}: el rechazo produjo llamadas: ${extra.map((c) => `${c.method} ${c.path}`).join(' | ')}`);
  eq(s.starts, 0, `${what}: ejecuciones iniciadas`); eq(s.outboxWrites, 0, `${what}: escrituras en cola`);
  eq(s.claimed, false, `${what}: devolución reclamada`); eq(s.stageMoved, false, `${what}: etapa movida`); eq(s.checkbox, false, `${what}: casilla`);
};
const stagePatches = () => calls.filter((c) => c.method === 'PATCH' && c.path.startsWith('localhost:7777') && !c.body.includes('custom_fields_values')).length;
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

test('Seguridad: credenciales inválidas se rechazan con 401 y sin ningún efecto', async () => {
  const invalidas: [string, HeadersInit][] = [
    ['sin credenciales', {}],
    ['bearer vacío', { Authorization: 'Bearer ' }],
    ['bearer distinto', bearer('otro-secreto')],
    ['bearer casi igual', bearer(MANAGED + 'x')],
    ['prefijo del secreto', bearer(MANAGED.slice(0, -1))],
    ['secreto sin esquema Bearer', { Authorization: MANAGED }],
    ['esquema Basic', { Authorization: `Basic ${MANAGED}` }],
    ['dos valores', { Authorization: `Bearer ${MANAGED}, Bearer x` }],
    ['clave pública como bearer', bearer('anon-test')],
    ['solo apikey', { apikey: 'anon-test' }],
    ['secreto administrado en cabecera heredada', { 'x-cron-token': MANAGED }],
    ['token heredado incorrecto', { 'x-cron-token': 'cron-no' }],
    ['token heredado como bearer', bearer('cron-ok')],
  ];
  for (const [nombre, headers] of invalidas) {
    reset(); const r = await call(headers);
    eq(r.status, 401, nombre); sinEfectos(nombre);
  }
});

test('Seguridad: con el secreto administrado ausente nadie entra como tarea programada', async () => {
  Deno.env.delete('LOVABLE_CRON_SECRET');
  try {
    for (const t of [MANAGED, 'undefined', 'null', '']) {
      reset(); const r = await call(bearer(t));
      eq(r.status, 401, `secreto ausente, bearer «${t}»`); sinEfectos(`secreto ausente, bearer «${t}»`);
    }
  } finally { Deno.env.set('LOVABLE_CRON_SECRET', MANAGED); }
});

test('Seguridad: con el token heredado ausente o vacío en la base, la cabecera heredada no autoriza', async () => {
  for (const guardado of [null, ''] as const) for (const enviado of ['', 'cron-ok', 'null']) {
    reset({ legacyToken: guardado }); const r = await call({ 'x-cron-token': enviado });
    eq(r.status, 401, `guardado ${String(guardado)}, enviado «${enviado}»`); sinEfectos('token heredado ausente');
  }
});

test('Seguridad: el secreto anterior solo vale si está configurado', async () => {
  reset(); eq((await call(bearer('secreto-anterior'))).status, 401, 'anterior no configurado'); sinEfectos('anterior no configurado');
  Deno.env.set('LOVABLE_CRON_SECRET_PREVIOUS', 'secreto-anterior');
  try {
    reset({ claimed: true }); const r = await call(bearer('secreto-anterior'));
    eq(r.status, 200, 'anterior configurado'); eq((await r.json()).processed, 0, 'sin trabajo pendiente');
  } finally { Deno.env.delete('LOVABLE_CRON_SECRET_PREVIOUS'); }
});

test('Seguridad: una sesión válida sin permiso recibe 403 y no produce efectos', async () => {
  reset({ isAdmin: false, hasPermission: false });
  const r = await call(bearer('user-session'));
  eq(r.status, 403, 'sin permiso'); sinEfectos('sin permiso');
  reset({ isAdmin: false, hasPermission: false });
  const exacto = await call(bearer('user-session'), { outbox_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
  eq(exacto.status, 403, 'sin permiso con alcance exacto'); sinEfectos('sin permiso con alcance exacto');
});

test('Seguridad: un operador con permiso pero sin rol de administrador no puede dirigir una devolución exacta', async () => {
  reset({ isAdmin: false, hasPermission: true });
  const r = await call(bearer('user-session'), { outbox_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
  eq(r.status, 403, 'operador con alcance exacto'); sinEfectos('operador con alcance exacto');
});

test('Seguridad: métodos no admitidos y diagnóstico anónimo no ejecutan nada', async () => {
  for (const m of ['GET', 'PUT', 'DELETE']) { reset(); eq((await call(bearer(MANAGED), undefined, m)).status, 405, m); sinEfectos(m); }
  reset(); const d = await call({}, undefined, 'GET', 'http://function.mock/?diagnostic=1');
  eq(d.status === 401 || d.status === 403, true, `diagnóstico anónimo (${d.status})`); sinEfectos('diagnóstico anónimo');
  reset(); const d2 = await call(bearer(MANAGED), undefined, 'GET', 'http://function.mock/?diagnostic=1');
  eq(d2.status === 401 || d2.status === 403, true, `diagnóstico con credencial de tarea (${d2.status})`); sinEfectos('diagnóstico con credencial de tarea');
});

test('Seguridad: la tarea programada no puede elegir una devolución concreta', async () => {
  reset(); const r = await call(bearer(MANAGED), { outbox_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
  eq(r.status, 400, 'alcance exacto por tarea'); sinEfectos('alcance exacto por tarea');
});

test('Duplicados: la credencial administrada procesa una vez y la siguiente ejecución no repite nada', async () => {
  reset();
  const a = await call(bearer(MANAGED));
  eq(a.status, 200, 'primera'); eq((await a.json()).processed, 1, 'primera procesa');
  eq(stagePatches(), 1, 'cambios de etapa tras la primera');
  const b = await call(bearer(MANAGED));
  eq(b.status, 200, 'segunda'); eq((await b.json()).processed, 0, 'segunda no procesa');
  eq(stagePatches(), 1, 'cambios de etapa acumulados'); eq(s.starts, 2, 'ejecuciones registradas');
});

test('Duplicados: tres ejecuciones simultáneas producen un único cambio de etapa', async () => {
  reset();
  const rs = await Promise.all([call(bearer(MANAGED)), call(bearer(MANAGED)), call({ 'x-cron-token': 'cron-ok' })]);
  const bodies = await Promise.all(rs.map((r) => r.json()));
  eq(rs.every((r) => r.status === 200), true, 'todas responden 200');
  eq(bodies.filter((b) => b.processed === 1).length, 1, 'ejecuciones que procesan');
  eq(bodies.filter((b) => b.scheduler === 'busy').length, 2, 'ejecuciones descartadas por ocupación');
  eq(s.starts, 1, 'ejecuciones que obtuvieron el turno'); eq(stagePatches(), 1, 'cambios de etapa');
  eq(calls.filter((c) => c.path.includes('/rpc/claim_kommo_devolucion_outbox')).length, 1, 'reclamos de la cola');
});
