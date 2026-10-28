import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { z } from 'zod';
import * as policy from '../../supabase/functions/_shared/automatico-inbound';
import * as inbound from '../../supabase/functions/_shared/inbound';
import * as pilot from '../../supabase/functions/_shared/piloto-inbound';
import { automaticDiagnosticResponse } from '../../supabase/functions/kommo-process-inbound/automatic-diagnostic';
const NOW = new Date('2026-10-23T20:00:00Z');
const config = (extra = {}) => JSON.stringify({ habilitado: true, inicio_at: '2026-10-23T19:30:00Z', pipeline_id: 12309759, status_id: 110350100, limite: 2, autorizacion_id: '11111111-2222-3333-4444-555555555555', ...extra });
const event = (extra = {}) => ({ id: '11111111-2222-3333-4444-555555555556', kommo_lead_id: 999, created_at: '2026-10-23T19:31:00Z', pipeline_id: 12309759, status_id: 110350100, estado: 'pendiente', intentos: 0, reintentable: true, last_modified: 100, ultimo_intento_at: null, proximo_intento_at: null, ...extra });

// In-memory Data API simulator: executes working source, not a certified deployed release.
function database(seed: Record<string, any[]>) {
  const tables = structuredClone(seed); const failures = new Set<string>();
  const api: any = { tables, failures, before: null, rpc: vi.fn(async (name: string, fields: any) => {
    if (failures.has('rpc')) return { error: { message: 'private database error' } };
    if (name === 'rescatar_eventos_inbound_colgados') return { data: 0 };
    const existing = tables.clientes.find(c => c.kommo_contact_id === fields.p_contact_id);
    if (existing) return { data: { resultado: 'existente', cliente_id: existing.id } };
    const id = `client-${tables.clientes.length}`;
    tables.clientes.push({ id, activo: true, kommo_contact_id: fields.p_contact_id, nombre: fields.p_nombre, dni: fields.p_dni, telefono: fields.p_telefono });
    return { data: { resultado: 'creado', cliente_id: id, origen: 'NUEVO' } };
  }), from(name: string) {
    tables[name] ??= [];
    let mode = 'select', patch: any, max = Infinity, one = false; const filters: any[] = [];
    const q: any = {
      select: () => q, eq: (k: string, v: any) => { filters.push((r: any) => r[k] === v); return q; },
      neq: (k: string, v: any) => { filters.push((r: any) => r[k] !== v); return q; },
      is: (k: string, v: any) => { filters.push((r: any) => (r[k] ?? null) === v); return q; },
      in: (k: string, v: any[]) => { filters.push((r: any) => v.includes(r[k])); return q; },
      gt: (k: string, v: any) => { filters.push((r: any) => r[k] > v); return q; },
      lt: (k: string, v: any) => { filters.push((r: any) => r[k] < v); return q; },
      or: () => q, order: () => q, limit: (n: number) => { max = n; return q; }, range: () => q,
      update: (v: any) => { mode = 'update'; patch = v; return q; },
      insert: (v: any) => { mode = 'insert'; patch = v; return q; },
      upsert: (v: any) => { mode = 'upsert'; patch = v; return q; },
      delete: () => { mode = 'delete'; return q; },
      maybeSingle: () => { one = true; return q; }, single: () => { one = true; return q; },
      then(resolve: any, reject: any) { return Promise.resolve().then(async () => {
        if (api.before) await api.before({ table: name, mode, patch });
        if (failures.has(name)) return { data: null, error: { message: 'sensitive failure' } };
        let rows = tables[name].filter(r => filters.every(f => f(r))).slice(0, max);
        if (mode === 'insert' || mode === 'upsert') {
          const key = name === 'app_internal_config' ? 'key' : 'kommo_lead_id';
          const existing = tables[name].find(r => r[key] === patch[key]);
          if (existing && mode === 'insert') return { error: { code: '23505' }, data: null };
          if (existing) Object.assign(existing, patch); else tables[name].push({ id: `row-${tables[name].length}`, ...patch });
          rows = [patch];
        }
        if (mode === 'update') rows.forEach(r => Object.assign(r, patch));
        if (mode === 'delete') tables[name] = tables[name].filter(r => !rows.includes(r));
        return { data: structuredClone(one ? rows[0] ?? null : rows), error: null };
      }).then(resolve, reject); }
    }; return q;
  } }; return api;
}

function setup(extra: { control?: string; events?: any[]; clients?: any[]; prereservas?: any[]; stage?: number } = {}) {
  const db = database({ app_internal_config: [{ key: policy.CLAVE_AUTOMATICO, value: extra.control ?? config() }, { key: 'kommo_cron_token', value: 'local-test-only' }], kommo_eventos_inbound: extra.events ?? [event()], clientes: extra.clients ?? [], kommo_prereservas: extra.prereservas ?? [], alquileres: [], kommo_envios: [] });
  const remote = vi.fn(async (cfg: any, id: number) => ({ id, pipeline_id: 12309759, status_id: extra.stage ?? 110350100, name: 'TEST', price: 50 }));
  let handler: (r: Request) => Promise<Response> = async () => new Response('', { status: 500 });
  const names: Record<string, any> = { ...policy, ...inbound, ...pilot, automaticDiagnosticResponse, z,
    Deno: { env: { get: () => 'test' }, serve: (h: any) => { handler = h; } },
    createClient: () => db, corsHeaders: {}, logBoot: () => ({ release: 'local-test' }), isDiagnostic: (r: Request) => new URL(r.url).searchParams.get('diagnostic') === '1',
    inboundDiagnosticResponse: vi.fn(), authorize: vi.fn(async () => ({ ok: false, status: 401 })), isAdminRequest: async () => true,
    getKommoConfig: () => ({}), getLeadWithContacts: remote, getContact: async (_: any, id: number) => ({ id, name: 'qa cliente' }),
    mainContactDecision: () => ({ contactId: 777, motivo: 'unico' }), customFieldByCode: () => '+34612345678',
    envNumber: (key: string) => key === 'KOMMO_FIELD_DNI' ? 1 : key === 'KOMMO_PIPELINE_ID' ? 12309759 : key === 'KOMMO_STAGE_DATOS_CLIENTE_ID' ? 110350100 : null,
    customFieldValue: (_: any, field: number) => field === 1 ? '001234558' : null,
    normalizePhone: inbound.normalizarTelefonoInbound, phoneVariants: (t: string) => t ? [t, t.replace('+', '')] : [],
  };
  const source = readFileSync('supabase/functions/kommo-process-inbound/index.ts', 'utf8').replace(/^import[\s\S]*?;\s*/gm, '');
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  new Function(...Object.keys(names), js)(...Object.values(names));
  const call = () => handler(new Request('https://example.test/?automatico=1', { method: 'POST', headers: { 'x-cron-token': 'local-test-only' }, body: '{}' }));
  return { db, remote, call, handler, names };
}

describe('2F-5G · cutoff and fail-closed policy', () => {
  it.each([null, '{', config({ habilitado: false }), config({ inicio_at: null }), config({ pipeline_id: 7 }), config({ status_id: 8 }), config({ limite: 21 }), config({ inicio_at: '2099-01-01T00:00:00Z' })])('invalid/OFF configuration blocks processing %#', raw => expect(policy.parseAutomatico(raw, NOW).activo).toBe(false));
  it('new post-activation event qualifies', () => expect(policy.elegibleAutomatico(policy.parseAutomatico(config(), NOW), event(), NOW)).toBe(true));
  it.each([{ created_at: '2026-10-23T19:29:00Z' }, { created_at: '2026-10-23T19:30:00Z' }, { estado: 'ignorado' }, { estado: 'procesado' }, { pipeline_id: 1 }, { status_id: 1 }, { intentos: 5 }, { reintentable: false }, { proximo_intento_at: '2099-01-01T00:00:00Z' }])('excluded event remains ineligible %#', patch => expect(policy.elegibleAutomatico(policy.parseAutomatico(config(), NOW), event(patch), NOW)).toBe(false));
  it('QA allowlist does not include another Lead', () => expect(policy.elegibleAutomatico(policy.parseAutomatico(config({ leads_qa: [998] }), NOW), event(), NOW)).toBe(false));
});

describe('2F-5G · actual HTTP processor with isolated data', () => {
  it('new client CE preserves zeroes, foreign E.164 and incomplete commercial data => review', async () => {
    const s = setup(); expect((await s.call()).status).toBe(200);
    expect(s.db.tables.clientes).toHaveLength(1); expect(s.db.tables.clientes[0]).toMatchObject({ dni: '001234558', telefono: '+34612345678', nombre: 'QA CLIENTE' });
    expect(s.db.tables.kommo_prereservas[0]).toMatchObject({ kommo_lead_id: 999, cliente_id: 'client-0', estado: 'requiere_revision' });
    expect(s.db.tables.kommo_eventos_inbound[0]).toMatchObject({ estado: 'procesado', intentos: 1 });
    expect(s.db.tables.alquileres).toHaveLength(0); expect(s.db.tables.kommo_envios).toHaveLength(0);
  });
  it('existing client reused, several Leads maintain independent prereservas', async () => {
    const s = setup({ events: [event(), event({ id: 'other-event', kommo_lead_id: 1000 })], clients: [{ id: 'existing', activo: true, kommo_contact_id: 777 }] });
    await s.call(); expect(s.db.tables.clientes).toHaveLength(1); expect(s.db.tables.kommo_prereservas.map((r: any) => r.kommo_lead_id)).toEqual([999, 1000]);
    expect(s.db.tables.kommo_prereservas.every((r: any) => r.cliente_id === 'existing')).toBe(true);
  });
  it('duplicate invocation creates no second client or reservation', async () => { const s = setup(); await s.call(); await s.call(); expect(s.db.tables.clientes).toHaveLength(1); expect(s.db.tables.kommo_prereservas).toHaveLength(1); expect(s.db.tables.kommo_eventos_inbound[0].intentos).toBe(1); });
  it('historical and pilot events unchanged', async () => { const events = [event({ created_at: '2026-10-23T19:20:00Z' }), event({ id: 'pilot', estado: 'procesado', intentos: 1 })]; const s = setup({ events }); await s.call(); expect(s.db.tables.kommo_eventos_inbound).toEqual(events); expect(s.db.tables.clientes).toHaveLength(0); });
  it('wrong remote stage (cancelled Lead) ignored without creation', async () => { const s = setup({ stage: 143 }); await s.call(); expect(s.db.tables.kommo_eventos_inbound[0].estado).toBe('ignorado'); expect(s.db.tables.clientes).toHaveLength(0); });
  it('converted reservation remains untouched', async () => { const previous = { id: 'p', kommo_lead_id: 999, estado: 'convertida', cliente_id: 'old', alquiler_numero_contrato: '000123' }; const s = setup({ prereservas: [previous] }); await s.call(); expect(s.db.tables.kommo_prereservas).toEqual([previous]); expect(s.db.tables.clientes).toHaveLength(0); });
  it('temporary Kommo error has backoff and no sensitive error output', async () => { const s = setup(); s.remote.mockRejectedValue(new Error('private phone +34612345678')); await s.call(); expect(s.db.tables.kommo_eventos_inbound[0]).toMatchObject({ estado: 'error', reintentable: true, ultimo_error: 'INBOUND_PROCESSING_FAILED' }); expect(s.db.tables.kommo_eventos_inbound[0].proximo_intento_at).toBeTruthy(); });
  it('PostgreSQL candidate error cannot trigger client creation', async () => { const s = setup(); s.db.failures.add('clientes'); await s.call(); expect(s.db.rpc).not.toHaveBeenCalled(); expect(s.db.tables.kommo_eventos_inbound[0].estado).toBe('error'); });
  it('attempt 5 is terminal', async () => { const s = setup({ events: [event({ intentos: 4 })] }); s.remote.mockRejectedValue(new Error('temporary')); await s.call(); expect(s.db.tables.kommo_eventos_inbound[0]).toMatchObject({ intentos: 5, reintentable: false, proximo_intento_at: null }); });
  it('OFF causes zero remote calls, zero claims', async () => { const s = setup({ control: config({ habilitado: false }) }); await s.call(); expect(s.remote).not.toHaveBeenCalled(); expect(s.db.tables.kommo_eventos_inbound[0].intentos).toBe(0); });
  it('kill-switch changed during remote fetch stops before client creation', async () => { const s = setup(); s.remote.mockImplementation(async (_: any, id: number) => { s.db.tables.app_internal_config.find((r: any) => r.key === policy.CLAVE_AUTOMATICO).value = config({ habilitado: false }); return { id, pipeline_id: 12309759, status_id: 110350100, name: 'TEST', price: 50 }; }); await s.call(); expect(s.db.tables.clientes).toHaveLength(0); expect(s.db.tables.kommo_eventos_inbound[0]).toMatchObject({ estado: 'pendiente', intentos: 0 }); });
  it('two simultaneous workers only create one identity', async () => { const s = setup(); await Promise.all([s.call(), s.call()]); expect(s.db.tables.clientes).toHaveLength(1); expect(s.db.tables.kommo_eventos_inbound[0].intentos).toBe(1); });
  it('retained crash lock prohibits takeover', async () => { const s = setup(); s.db.tables.app_internal_config.push({ key: policy.CLAVE_WORKER, value: 'crashed worker' }); expect((await s.call()).status).toBe(409); expect(s.db.tables.clientes).toHaveLength(0); });
  it('partial client commit requires reconciliation: preserves attempt and blocks automatic retry', async () => { const s = setup(); s.db.rpc.mockImplementationOnce(async (_: string, fields: any) => { s.db.tables.clientes.push({ id: 'partial', activo: true, kommo_contact_id: fields.p_contact_id, dni: fields.p_dni, telefono: fields.p_telefono }); s.db.failures.add('kommo_prereservas'); return { data: { resultado: 'creado', cliente_id: 'partial', origen: 'NUEVO' } }; }); await s.call(); expect(s.db.tables.clientes).toHaveLength(1); expect(s.db.tables.kommo_prereservas).toHaveLength(0); expect(s.db.tables.kommo_eventos_inbound[0]).toMatchObject({ estado: 'error', intentos: 1, reintentable: false, ultimo_error: 'INBOUND_PARTIAL_EFFECT_REVIEW' }); s.db.failures.delete('kommo_prereservas'); await s.call(); expect(s.db.tables.clientes).toHaveLength(1); expect(s.db.tables.kommo_prereservas).toHaveLength(0); });
  it('Lead occupied by contract creates no client and stays in review', async () => { const s = setup(); s.db.tables.alquileres.push({ kommo_lead_id: 999, numero_contrato: '000111' }); await s.call(); expect(s.db.tables.clientes).toHaveLength(0); expect(s.db.tables.kommo_prereservas[0].estado).toBe('requiere_revision'); });
  it('conflicting document and phone identities never merge or create', async () => { const s = setup({ clients: [{ id: 'a', activo: true, dni: '001234558' }, { id: 'b', activo: true, telefono: '+34612345678' }] }); await s.call(); expect(s.db.tables.clientes).toHaveLength(2); expect(s.db.rpc).not.toHaveBeenCalled(); expect(s.db.tables.kommo_prereservas[0].estado).toBe('requiere_revision'); });
  it('batch limited to 2 and outbound token untouched', async () => { const s = setup({ events: [event(), event({ id: 'b', kommo_lead_id: 1000 }), event({ id: 'c', kommo_lead_id: 1001 })] }); await s.call(); expect(s.db.tables.kommo_prereservas).toHaveLength(2); expect(s.db.tables.app_internal_config.find((r: any) => r.key === 'kommo_cron_token').value).toBe('local-test-only'); expect(s.db.rpc.mock.calls.some((r: any) => r[0] === 'rescatar_eventos_inbound_colgados')).toBe(false); });
  it('unauthorized automatic request rejected; manual still requires session', async () => { const s = setup(); expect((await s.handler(new Request('https://example.test/?automatico=1', { method: 'POST', body: '{}' }))).status).toBe(401); expect((await s.handler(new Request('https://example.test', { method: 'POST', body: '{}' }))).status).toBe(401); expect(s.remote).not.toHaveBeenCalled(); });
  it('admin diagnostics read only; visitor cannot read', async () => { const s = setup(); const req = new Request('https://example.test/?automatico=1&diagnostic=1'); const denied = await automaticDiagnosticResponse(req, s.db, {}, {}, async () => false); expect(denied.status).toBe(403); const res = await automaticDiagnosticResponse(req, s.db, {}, {}, async () => true); expect((await res.json()).automatizacion.conteos.pendientes_elegibles).toBe(1); expect(s.db.tables.kommo_eventos_inbound[0].intentos).toBe(0); });
});

function gate() {
  let release: () => void = () => undefined;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

describe('2F-5G.1B · deterministic overlapping operations (mock Data API, not PostgreSQL certification)', () => {
  it('cron overlaps while first worker is paused at remote read: second cannot enter', async () => {
    const s = setup(); const entered = gate(); const resume = gate();
    s.remote.mockImplementationOnce(async (_: any, id: number) => { entered.release(); await resume.wait; return { id, pipeline_id: 12309759, status_id: 110350100, name: 'TEST', price: 50 }; });
    const first = s.call(); await entered.wait;
    const second = await s.call(); await second.text(); expect(second.status).toBe(409);
    resume.release(); const response = await first; await response.text();
    expect(s.db.tables.clientes).toHaveLength(1); expect(s.db.tables.kommo_prereservas).toHaveLength(1);
    expect(s.db.tables.kommo_eventos_inbound[0].intentos).toBe(1);
  });
  it('two events for one Lead in overlapping cron calls yield one prereserva and one identity', async () => {
    const s = setup({ events: [event(), event({ id: 'second', last_modified: 101 })] });
    const entered = gate(); const resume = gate();
    s.remote.mockImplementationOnce(async (_: any, id: number) => { entered.release(); await resume.wait; return { id, pipeline_id: 12309759, status_id: 110350100, name: 'TEST', price: 50 }; });
    const first = s.call(); await entered.wait; const rejected = await s.call(); await rejected.text(); expect(rejected.status).toBe(409);
    resume.release(); await (await first).text();
    expect(s.db.tables.clientes).toHaveLength(1); expect(s.db.tables.kommo_prereservas).toHaveLength(1);
    expect(s.db.tables.kommo_prereservas[0].kommo_last_modified).toBe(101);
    expect(s.db.tables.kommo_eventos_inbound.every((r: any) => r.estado === 'procesado' && r.intentos === 1)).toBe(true);
  });
  it('conversion overlaps prereserva CAS: converted row is preserved', async () => {
    const previous = { id: 'p', kommo_lead_id: 999, kommo_last_modified: 99, estado: 'requiere_revision', cliente_id: 'existing', alquiler_numero_contrato: null };
    const s = setup({ prereservas: [previous], clients: [{ id: 'existing', activo: true, kommo_contact_id: 777 }] });
    const entered = gate(); const resume = gate();
    s.db.before = async (op: any) => { if (op.table === 'kommo_prereservas' && op.mode === 'update') { entered.release(); await resume.wait; } };
    const run = s.call(); await entered.wait;
    Object.assign(s.db.tables.kommo_prereservas[0], { estado: 'convertida', alquiler_numero_contrato: 'QA-ONLY' });
    resume.release(); await (await run).text();
    expect(s.db.tables.kommo_prereservas[0]).toMatchObject({ estado: 'convertida', kommo_last_modified: 99, alquiler_numero_contrato: 'QA-ONLY' });
    expect(s.db.tables.kommo_eventos_inbound[0].estado).toBe('error');
  });
  it('B3 FIX: OFF after RPC may have committed preserves attempt and demands manual review', async () => {
    const s = setup(); const entered = gate(); const resume = gate();
    s.db.rpc.mockImplementationOnce(async (_: string, fields: any) => { entered.release(); await resume.wait; s.db.tables.clientes.push({ id: 'partial-off', activo: true, kommo_contact_id: fields.p_contact_id }); return { data: { resultado: 'creado', cliente_id: 'partial-off' } }; });
    const run = s.call(); await entered.wait;
    s.db.tables.app_internal_config.find((r: any) => r.key === policy.CLAVE_AUTOMATICO).value = config({ habilitado: false });
    resume.release(); await (await run).text();
    expect(s.db.tables.clientes).toHaveLength(1); expect(s.db.tables.kommo_prereservas).toHaveLength(0);
    expect(s.db.tables.kommo_eventos_inbound[0]).toMatchObject({ estado: 'error', intentos: 1, reintentable: false, ultimo_error: 'INBOUND_PARTIAL_EFFECT_REVIEW' });
  });
  it('B2 FIX: concurrent Contact assignment rejects an incorrect association', async () => {
    const s = setup({ clients: [{ id: 'existing', activo: true, kommo_contact_id: null, dni: '001234558' }] });
    const entered = gate(); const resume = gate();
    s.db.before = async (op: any) => { if (op.table === 'clientes' && op.mode === 'update') { entered.release(); await resume.wait; } };
    const run = s.call(); await entered.wait;
    s.db.tables.clientes[0].kommo_contact_id = 888;
    resume.release(); await (await run).text();
    expect(s.db.tables.clientes[0].kommo_contact_id).toBe(888);
    expect(s.db.tables.kommo_prereservas).toHaveLength(0);
    expect(s.db.tables.kommo_eventos_inbound[0].estado).toBe('error');
  });
  it('B2 FIX: concurrent identical Contact assignment remains idempotent', async () => {
    const s = setup({ clients: [{ id: 'existing', activo: true, kommo_contact_id: null, dni: '001234558' }] });
    const entered = gate(); const resume = gate();
    s.db.before = async (op: any) => { if (op.table === 'clientes' && op.mode === 'update') { entered.release(); await resume.wait; } };
    const run = s.call(); await entered.wait;
    s.db.tables.clientes[0].kommo_contact_id = 777;
    resume.release(); await (await run).text();
    expect(s.db.tables.clientes).toHaveLength(1);
    expect(s.db.tables.kommo_prereservas[0]).toMatchObject({ cliente_id: 'existing', kommo_contact_id: 777 });
    expect(s.db.tables.kommo_eventos_inbound[0].estado).toBe('procesado');
  });
  it('B4 FIX: lost CAS on ignored transition must not return terminal success', async () => {
    const s = setup({ stage: 143 });
    s.db.before = async (op: any) => {
      if (op.table === 'kommo_eventos_inbound' && op.patch?.estado === 'ignorado') {
        s.db.tables.kommo_eventos_inbound[0].ultimo_intento_at = '2020-01-01T00:00:00Z';
      }
    };
    const response = await s.call();
    expect(response.status).toBe(409);
    expect(s.db.tables.kommo_eventos_inbound[0].estado).toBe('procesando');
    expect(s.db.tables.app_internal_config.some((r: any) => r.key === policy.CLAVE_WORKER)).toBe(true);
  });
  it('B4 FIX: failed ignored checkpoint is not reported as terminal and retains singleton', async () => {
    const s = setup({ stage: 143 });
    s.db.before = async (op: any) => { if (op.table === 'kommo_eventos_inbound' && op.patch?.estado === 'ignorado') s.db.failures.add('kommo_eventos_inbound'); };
    const response = await s.call(); const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.code).toBe('INBOUND_WORKER_BUSY_OR_FAILED');
    expect(s.db.tables.kommo_eventos_inbound[0].estado).toBe('procesando');
    expect(s.db.tables.app_internal_config.some((r: any) => r.key === policy.CLAVE_WORKER)).toBe(true);
  });
  it('B5 FIX: error checkpoint failure preserves singleton until explicit reconciliation', async () => {
    const s = setup(); s.remote.mockRejectedValue(new Error('test failure'));
    s.db.before = async (op: any) => { if (op.table === 'kommo_eventos_inbound' && op.patch?.estado === 'error') s.db.failures.add('kommo_eventos_inbound'); };
    const first = await s.call(); expect(first.status).toBe(409);
    expect(s.db.tables.kommo_eventos_inbound[0].estado).toBe('procesando');
    expect(s.db.tables.app_internal_config.some((r: any) => r.key === policy.CLAVE_WORKER)).toBe(true);
    s.db.failures.clear(); s.db.before = null;
    const second = await s.call(); expect(second.status).toBe(409);
    expect(s.db.tables.kommo_eventos_inbound[0].estado).toBe('procesando'); expect(s.db.tables.clientes).toHaveLength(0);
  });
  it('B1 FIX: manual holds shared singleton so automatic cannot overlap another Lead', async () => {
    const s = setup({ control: config({ habilitado: false }), events: [event(), event({ id: 'auto-event', kommo_lead_id: 1000 })], clients: [{ id: 'existing', activo: true, kommo_contact_id: 777 }] });
    s.names.authorize.mockResolvedValue({ ok: true, status: 200, admin: s.db });
    const manualEntered = gate(); const resumeManual = gate();
    s.remote.mockImplementationOnce(async (_: any, id: number) => { manualEntered.release(); await resumeManual.wait; return { id, pipeline_id: 12309759, status_id: 110350100, name: 'TEST', price: 50 }; });
    const manual = s.handler(new Request('https://example.test', { method: 'POST', body: JSON.stringify({ evento_id: event().id }) }));
    await manualEntered.wait;
    s.db.tables.app_internal_config.find((r: any) => r.key === policy.CLAVE_AUTOMATICO).value = config();
    const auto = await s.call(); await auto.text(); expect(auto.status).toBe(409);
    resumeManual.release(); const manualResponse = await manual; await manualResponse.text();
    expect(manualResponse.status).toBe(200);
    expect(s.db.tables.kommo_prereservas.map((r: any) => r.kommo_lead_id)).toEqual([999]);
    expect(s.db.tables.kommo_eventos_inbound.find((r: any) => r.kommo_lead_id === 1000)?.estado).toBe('pendiente');
    expect(s.db.tables.clientes).toHaveLength(1);
  });
  it('B1 FIX: two manual requests serialize with shared singleton; only one processes', async () => {
    const s = setup({ control: config({ habilitado: false }), clients: [{ id: 'existing', activo: true, kommo_contact_id: 777 }] });
    s.names.authorize.mockResolvedValue({ ok: true, status: 200, admin: s.db });
    const request = () => s.handler(new Request('https://example.test', { method: 'POST', body: '{}' }));
    const responses = await Promise.all([request(), request()]); await Promise.all(responses.map(r => r.text()));
    expect(responses.map(r => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(s.db.tables.kommo_eventos_inbound[0]).toMatchObject({ estado: 'procesado', intentos: 1 });
    expect(s.db.tables.kommo_prereservas).toHaveLength(1); expect(s.db.tables.clientes).toHaveLength(1);
  });
  it('manual partial Contact link plus failed prereserva write requires reconciliation and no automatic retry', async () => {
    const s = setup({ control: config({ habilitado: false }), clients: [{ id: 'existing', activo: true, kommo_contact_id: null, dni: '001234558' }] });
    s.names.authorize.mockResolvedValue({ ok: true, status: 200, admin: s.db });
    s.db.before = async (op: any) => {
      if (op.table === 'kommo_prereservas' && op.mode === 'insert') s.db.failures.add('kommo_prereservas');
    };
    const request = () => s.handler(new Request('https://example.test', { method: 'POST', body: '{}' }));
    const first = await request(); const body = await first.json();
    expect(first.status).toBe(200);
    expect(s.db.tables.clientes[0].kommo_contact_id).toBe(777);
    expect(s.db.tables.kommo_prereservas).toHaveLength(0);
    expect(s.db.tables.kommo_eventos_inbound[0]).toMatchObject({
      estado: 'error', intentos: 1, reintentable: false,
      proximo_intento_at: null, ultimo_error: 'INBOUND_PARTIAL_EFFECT_REVIEW',
    });
    expect(body.resultados[0].agotado).toBe(true);
    // A possible committed write must not be replayed by a new manual invocation.
    s.db.failures.clear(); s.db.before = null;
    const second = await request(); const retried = await second.json();
    expect(retried.procesados).toBe(0);
    expect(s.db.tables.kommo_eventos_inbound[0].intentos).toBe(1);
    expect(s.db.tables.kommo_prereservas).toHaveLength(0);
  });
  it('manual read-only failure before any possible mutation remains retryable', async () => {
    const s = setup({ control: config({ habilitado: false }) });
    s.names.authorize.mockResolvedValue({ ok: true, status: 200, admin: s.db });
    s.remote.mockRejectedValue(new Error('qa failure before mutation'));
    const response = await s.handler(new Request('https://example.test', { method: 'POST', body: '{}' }));
    expect(response.status).toBe(200);
    expect(s.db.tables.kommo_eventos_inbound[0].estado).toBe('error');
    expect(s.db.tables.kommo_eventos_inbound[0].reintentable).toBe(true);
    expect(s.db.tables.kommo_eventos_inbound[0].proximo_intento_at).toBeTruthy();
    expect(s.db.tables.clientes).toHaveLength(0);
    expect(s.db.tables.kommo_prereservas).toHaveLength(0);
  });
  it('different Leads same Contact overlap during identity RPC: single worker then second run reuses identity', async () => {
    const s = setup({ control: config({ limite: 1 }), events: [event(), event({ id: 'second-lead', kommo_lead_id: 1000 })] });
    const entered = gate(); const resume = gate();
    s.db.rpc.mockImplementationOnce(async (_: string, fields: any) => {
      entered.release(); await resume.wait;
      s.db.tables.clientes.push({ id: 'one-contact', activo: true, kommo_contact_id: fields.p_contact_id, dni: fields.p_dni, telefono: fields.p_telefono });
      return { data: { resultado: 'creado', cliente_id: 'one-contact' } };
    });
    const first = s.call(); await entered.wait;
    const overlap = await s.call(); await overlap.text(); expect(overlap.status).toBe(409);
    resume.release(); await (await first).text(); await (await s.call()).text();
    expect(s.db.tables.clientes).toHaveLength(1);
    expect(s.db.tables.kommo_prereservas.map((r: any) => r.kommo_lead_id)).toEqual([999, 1000]);
    expect(s.db.tables.kommo_prereservas.every((r: any) => r.cliente_id === 'one-contact')).toBe(true);
  });
});
