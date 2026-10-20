import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveLeadForContrato } from '../../supabase/functions/_shared/contrato-lead';
import { findContractReference } from '../../supabase/functions/_shared/lead-reference';
import { getContactLeadsPaginated } from '../../supabase/functions/_shared/kommo';

const cfg = { token: 'mock', subdomain: 'mock' };
const field = 3904935;
const ctx = (numeroContrato = '000650') => ({ numeroContrato, clienteId: 'client', clienteNombre: 'QA', clienteDni: '12345678', clienteTelefono: '912345678', total: 90, disfraces: [], fechaRecoge: null, fechaDevuelve: null, alquilerIds: [numeroContrato] });
function lead(id: number, reference?: string, extra = {}) {
  return { id, pipeline_id: 100, status_id: 5, _embedded: { contacts: [{ id: 7, is_main: true }] }, custom_fields_values: reference === undefined ? [] : [{ field_id: field, values: [{ value: reference }] }], ...extra };
}
function database() {
  const claims = new Map<string, string>();
  const assigned = new Map<string, number>();
  let failPersistence = false;
  const db = { from: (table: string) => {
    const filters: Record<string, unknown> = {}; let mode = 'read'; let patch: any;
    const execute = () => {
      if (table === 'app_internal_config') {
        const key = String(filters.key);
        if (mode === 'delete' && claims.get(key) === filters.value) claims.delete(key);
        if (mode === 'update') {
          if (claims.get(key) !== filters.value) return { data: null, error: null };
          claims.set(key, patch.value); return { data: { key }, error: null };
        }
        if (mode === 'read') return { data: claims.has(key) ? { value: claims.get(key) } : null, error: null };
        return { data: [], error: null };
      }
      if (table === 'clientes') return { data: { kommo_contact_id: 7 }, error: null };
      if (table === 'alquileres') {
        if (mode === 'update') {
          if (failPersistence) return { error: { message: 'unavailable' } };
          assigned.set(String(filters.numero_contrato ?? filters.ids), patch.kommo_lead_id); return { data: null, error: null };
        }
        if (filters.other) return { data: [...assigned].filter(([n, id]) => n !== filters.other && id === filters.kommo_lead_id).map(([numero_contrato]) => ({ numero_contrato })), error: null };
        const id = assigned.get(String(filters.numero_contrato));
        return { data: id ? [{ kommo_lead_id: id }] : [], error: null };
      }
      return { data: [], error: null };
    };
    const c: any = {
      select: () => c, eq: (k: string, v: unknown) => { filters[k] = v; return c; },
      neq: (_k: string, v: unknown) => { filters.other = v; return c; }, not: () => c, is: () => c,
      in: (_k: string, v: unknown[]) => { filters.ids = v[0]; return c; },
      update: (v: unknown) => { mode = 'update'; patch = v; return c; },
      delete: () => { mode = 'delete'; return c; },
      insert: async (row: any) => { if (claims.has(row.key)) return { error: { code: '23505' } }; claims.set(row.key, row.value); return { error: null }; },
      limit: async () => ({ data: [], error: null }), maybeSingle: async () => execute(),
      then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject),
    };
    return c;
  } };
  return { db: db as any, claims, assigned, fail: () => { failPersistence = true; }, restore: () => { failPersistence = false; } };
}
function remote(initial: any[] = [], lost: 'none' | 'network' | 'timeout' | '500' | 'malformed' = 'none', visible = true) {
  const rows = [...initial]; const posts: any[] = []; const patches: any[] = [];
  const fetch = vi.fn(async (url: unknown, opts: RequestInit = {}) => {
    const path = new URL(String(url)).pathname;
    if (opts.method === 'POST') {
      const payload = JSON.parse(String(opts.body))[0]; posts.push(payload);
      const created = lead(1000 + posts.length, payload.custom_fields_values[0].values[0].value);
      if (visible) rows.push(created);
      if (lost === 'network') throw new Error('network');
      if (lost === 'timeout') return new Promise<Response>((_r, reject) => opts.signal?.addEventListener('abort', () => reject(new Error('abort'))));
      if (lost === '500') return new Response('{}', { status: 500 });
      if (lost === 'malformed') return new Response('{}');
      return Response.json({ _embedded: { leads: [{ id: created.id }] } });
    }
    if (opts.method === 'PATCH') { patches.push(opts.body); return Response.json({}); }
    if (path === '/api/v4/contacts/7') return Response.json({ id: 7, _embedded: { leads: rows.map((r) => ({ id: r.id })) } });
    if (path === '/api/v4/leads') return Response.json({ _embedded: { leads: rows } });
    const id = Number(path.split('/').pop());
    return Response.json(rows.find((r) => r.id === id));
  });
  vi.stubGlobal('fetch', fetch);
  return { rows, posts, patches, fetch };
}
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('Deno', { env: { get: (key: string) => ({ KOMMO_PIPELINE_ID: '100', KOMMO_FIELD_CONTRATO: String(field), KOMMO_FIELD_DNI: '55' }[key]) } }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
async function settle<T>(promise: Promise<T>): Promise<T> {
  const result = promise.then(value => ({ value }), error => ({ error }));
  await vi.runAllTimersAsync();
  const out = await result;
  if ('error' in out) throw out.error;
  return out.value;
}
describe('Fase 2C-W deterministic Lead reference', () => {
  it('new Lead initial POST contains exact institutional reference 000650', async () => {
    const r = remote(); const d = database();
    expect(await settle(resolveLeadForContrato(d.db, cfg, ctx()))).toEqual({ contactId: 7, leadId: 1001, created: true });
    expect(r.posts).toHaveLength(1);
    expect(r.posts[0].custom_fields_values).toEqual([{ field_id: 3904935, values: [{ value: '000650' }] }]);
    expect(d.assigned.get('000650')).toBe(1001);
  });
  it('prior exact reference reuses Lead without POST', async () => {
    const r = remote([lead(650, '000650')]);
    expect((await settle(resolveLeadForContrato(database().db, cfg, ctx()))).leadId).toBe(650);
    expect(r.posts).toHaveLength(0);
  });
  for (const kind of ['timeout', 'network', '500', 'malformed'] as const) it(`${kind} creation response recovers exact Lead with only one POST`, async () => {
    const r = remote([], kind); const d = database();
    expect((await settle(resolveLeadForContrato(d.db, cfg, ctx()))).leadId).toBe(1001);
    expect(r.posts).toHaveLength(1); expect(d.claims.size).toBe(0);
  });
  it('timeout without visible reference is retryable uncertain and never repeats POST', async () => {
    const r = remote([], 'timeout', false); const d = database();
    await expect(settle(resolveLeadForContrato(d.db, cfg, ctx()))).rejects.toMatchObject({ uncertain: true, retryable: true });
    expect(r.posts).toHaveLength(1); expect(d.claims.size).toBe(2);
  });
  it('two exact reference Leads fail integrity before POST', async () => {
    const r = remote([lead(1, '000650'), lead(2, '000650')]);
    await expect(settle(resolveLeadForContrato(database().db, cfg, ctx()))).rejects.toThrow(/integridad/);
    expect(r.posts).toHaveLength(0);
  });
  it('lost response with two matches retains protection', async () => {
    const r = remote([], 'network'); const original = r.fetch.getMockImplementation();
    r.fetch.mockImplementation(async (url, opts = {}) => {
      const result = original ? original(url, opts) : Promise.reject(new Error('missing mock'));
      if (opts.method === 'POST') { r.rows.push(lead(2000, '000650')); }
      return result;
    });
    const d = database();
    await expect(settle(resolveLeadForContrato(d.db, cfg, ctx()))).rejects.toThrow(/integridad/);
    expect(d.claims.size).toBe(2); expect(r.posts).toHaveLength(1);
  });
  it('ACEPTADO and RECIBI concurrent resolutions finish with same Lead and one POST', async () => {
    const r = remote(); const d = database();
    const pair = await settle(Promise.all([resolveLeadForContrato(d.db, cfg, ctx()), resolveLeadForContrato(d.db, cfg, ctx())]));
    expect(pair.map(x => x.leadId)).toEqual([1001, 1001]); expect(r.posts).toHaveLength(1);
  });
  it('later retry finds late reference despite retained claim without another POST', async () => {
    const r = remote([], 'network', false); const d = database();
    await expect(settle(resolveLeadForContrato(d.db, cfg, ctx()))).rejects.toMatchObject({ uncertain: true });
    const owner = [...d.claims.entries()]; r.rows.push(lead(1001, '000650'));
    expect((await settle(resolveLeadForContrato(d.db, cfg, ctx()))).leadId).toBe(1001);
    expect(r.posts).toHaveLength(1); expect([...d.claims.entries()]).toEqual(owner);
  });
  it('later retry still absent cannot authorize a second POST by attempts or elapsed time', async () => {
    const r = remote([], 'network', false); const d = database();
    await expect(settle(resolveLeadForContrato(d.db, cfg, ctx()))).rejects.toMatchObject({ uncertain: true });
    await expect(settle(resolveLeadForContrato(d.db, cfg, ctx()))).rejects.toMatchObject({ uncertain: true });
    expect(r.posts).toHaveLength(1); expect(d.claims.size).toBe(2);
  });
  it('000650 and 000651 same Contact get independent references and never adopt each other', async () => {
    const r = remote(); const d = database();
    const a = await settle(resolveLeadForContrato(d.db, cfg, ctx('000650')));
    const b = await settle(resolveLeadForContrato(d.db, cfg, ctx('000651')));
    expect([a.contactId, b.contactId]).toEqual([7, 7]); expect([a.leadId, b.leadId]).toEqual([1001, 1002]);
    expect(r.posts.map(p => p.custom_fields_values[0].values[0].value)).toEqual(['000650', '000651']);
    expect((await settle(resolveLeadForContrato(d.db, cfg, ctx('000650')))).leadId).toBe(1001);
    expect(r.posts).toHaveLength(2);
  });
  it('leading zeroes, pipeline, and title are never interchangeable reference identity', () => {
    expect(findContractReference([lead(1, '650'), lead(2, '000650', { pipeline_id: 999 }), lead(3, undefined, { name: 'Contrato N° 000650' })], 100, field, '000650')).toBeNull();
  });
  it('preexisting selected Lead without reference remains reusable', async () => {
    const r = remote([lead(50)]); const d = database(); d.assigned.set('000650', 50);
    expect((await settle(resolveLeadForContrato(d.db, cfg, ctx()))).leadId).toBe(50); expect(r.posts).toHaveLength(0); expect(r.patches).toHaveLength(0);
  });
  it('Fase 2E: preexisting Lead with another reference is a contractual conflict, preserved without PATCH', async () => {
    const r = remote([lead(50, '000651')]); const d = database(); d.assigned.set('000650', 50);
    await expect(settle(resolveLeadForContrato(d.db, cfg, ctx()))).rejects.toMatchObject({ code: 'CONTRACT_REFERENCE_CONFLICT' });
    expect(r.rows[0].custom_fields_values[0].values[0].value).toBe('000651'); expect(r.patches).toHaveLength(0); expect(r.posts).toHaveLength(0);
  });
  it('remote POST followed by failed local persistence retains claim and can recover later', async () => {
    const r = remote(); const d = database(); d.fail();
    await expect(settle(resolveLeadForContrato(d.db, cfg, ctx()))).rejects.toThrow(/guardar/); expect(d.claims.size).toBe(2);
    d.restore(); expect((await settle(resolveLeadForContrato(d.db, cfg, ctx()))).leadId).toBe(1001); expect(r.posts).toHaveLength(1);
  });
  it('Fase 2E: reference lookup uses the official Contact relation, never filter[contacts_ids]', async () => {
    const fetch = vi.fn(async (url: unknown) => {
      const u = String(url);
      if (u.includes('/contacts/7')) return Response.json({ id: 7, _embedded: { leads: [{ id: 650 }] } });
      // Kommo devuelve además Leads ajenos: deben descartarse.
      return Response.json({ _embedded: { leads: [lead(650, '000650'), lead(999, '000650', { _embedded: { contacts: [{ id: 8, is_main: true }] } })] } });
    });
    vi.stubGlobal('fetch', fetch);
    const rows = await getContactLeadsPaginated(cfg, 7);
    expect(rows.map((r) => r.id)).toEqual([650]);
    expect(findContractReference(rows, 100, field, '000650')).toBe(650);
    expect(fetch.mock.calls.some((c) => String(c[0]).includes('contacts_ids'))).toBe(false);
  });
});