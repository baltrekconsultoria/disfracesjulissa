import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveLeadForContrato } from '../../supabase/functions/_shared/contrato-lead';
import { filtrarLeadsOcupados } from '../../supabase/functions/_shared/lead-ocupacion';
import { contractReference } from '../../supabase/functions/_shared/lead-reference';

const cfg = { token: 'mock', subdomain: 'mock' };
const field = 3904935;
const CONTACT = 78795217;
const ctx = (numeroContrato = '000665') => ({ numeroContrato, clienteId: 'client', clienteNombre: 'QA', clienteDni: '43070803', clienteTelefono: '912345678', total: 80, disfraces: [], fechaRecoge: null, fechaDevuelve: null, alquilerIds: [numeroContrato] });
function lead(id: number, reference?: string, extra = {}) {
  return { id, pipeline_id: 100, status_id: 96344683, _embedded: { contacts: [{ id: CONTACT, is_main: true }] }, custom_fields_values: reference === undefined ? [] : [{ field_id: field, values: [{ value: reference }] }], ...extra };
}
const ref = (l: any) => contractReference(l, field);

/** Local DB: `local` = [numero_contrato, lead_id] pairs in alquileres; envios separately. */
function database(local: [string, number][] = [], envios: [string, number][] = []) {
  const claims = new Map<string, string>();
  const assigned = new Map<string, number>();
  const db = { from: (table: string) => {
    const f: Record<string, any> = {}; let mode = 'read'; let patch: any;
    const execute = () => {
      if (table === 'app_internal_config') {
        const key = String(f.key);
        if (mode === 'delete' && claims.get(key) === f.value) claims.delete(key);
        if (mode === 'update') { if (claims.get(key) !== f.value) return { data: null, error: null }; claims.set(key, patch.value); return { data: { key }, error: null }; }
        if (mode === 'read') return { data: claims.has(key) ? { value: claims.get(key) } : null, error: null };
        return { data: [], error: null };
      }
      if (table === 'clientes') return { data: { kommo_contact_id: CONTACT }, error: null };
      const rows = table === 'alquileres' ? local : table === 'kommo_envios' ? envios : [];
      if (mode === 'update' && table === 'alquileres') { assigned.set(String(f.numero_contrato ?? f.in_numero_contrato?.[0]), patch.kommo_lead_id); return { data: null, error: null }; }
      if (f.in_kommo_lead_id) return { data: rows.filter(([, id]) => f.in_kommo_lead_id.includes(id)).map(([numero_contrato, kommo_lead_id]) => ({ numero_contrato, kommo_lead_id })), error: null };
      if (f.other !== undefined) return { data: [...rows, ...assigned].filter(([n, id]) => n !== f.other && id === f.kommo_lead_id).map(([numero_contrato]) => ({ numero_contrato })), error: null };
      if (table === 'alquileres' || table === 'kommo_envios') {
        const id = assigned.get(String(f.numero_contrato));
        return { data: id ? [{ kommo_lead_id: id }] : [], error: null };
      }
      return { data: [], error: null };
    };
    const c: any = {
      select: () => c, eq: (k: string, v: unknown) => { f[k] = v; return c; },
      neq: (_k: string, v: unknown) => { f.other = v; return c; }, not: () => c, is: () => c,
      in: (k: string, v: unknown[]) => { f[`in_${k}`] = v; return c; },
      update: (v: unknown) => { mode = 'update'; patch = v; return c; },
      delete: () => { mode = 'delete'; return c; },
      insert: async (row: any) => { if (claims.has(row.key)) return { error: { code: '23505' } }; claims.set(row.key, row.value); return { error: null }; },
      limit: async () => ({ data: [], error: null }), maybeSingle: async () => execute(),
      then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject),
    };
    return c;
  } };
  return { db: db as any, assigned, claims };
}
function remote(initial: any[] = []) {
  const rows = [...initial]; const posts: any[] = []; const patches: any[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: unknown, opts: RequestInit = {}) => {
    const path = new URL(String(url)).pathname;
    if (opts.method === 'POST') {
      const payload = JSON.parse(String(opts.body))[0]; posts.push(payload);
      const created = lead(9000 + posts.length, payload.custom_fields_values[0].values[0].value);
      rows.push(created);
      return Response.json({ _embedded: { leads: [{ id: created.id }] } });
    }
    if (opts.method === 'PATCH') { patches.push({ path, body: opts.body }); return Response.json({}); }
    if (path === `/api/v4/contacts/${CONTACT}`) return Response.json({ id: CONTACT, _embedded: { leads: rows.map((r) => ({ id: r.id })) } });
    if (path === '/api/v4/leads') return Response.json({ _embedded: { leads: rows } });
    const id = Number(path.split('/').pop());
    return Response.json(rows.find((r) => r.id === id));
  }));
  return { rows, posts, patches };
}
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('Deno', { env: { get: (k: string) => ({ KOMMO_PIPELINE_ID: '100', KOMMO_FIELD_CONTRATO: String(field), KOMMO_FIELD_DNI: '55' }[k]) } }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
async function settle<T>(p: Promise<T>): Promise<T> {
  const r = p.then((value) => ({ value }), (error) => ({ error }));
  await vi.runAllTimersAsync();
  const out: any = await r; if ('error' in out) throw out.error; return out.value;
}

describe('Fase 2F-4G — Leads ocupados por otro contrato', () => {
  it('caso real 000665: Lead 64450509 de 000635 es NO ELEGIBLE → crear Lead nuevo (puro)', () => {
    const r = filtrarLeadsOcupados([lead(64450509)], '000665', ref, [{ lead_id: 64450509, numero_contrato: '000635' }]);
    expect(r).toEqual({ tipo: 'ok', libres: [], ocupados: [{ lead_id: 64450509, contratos: ['000635'] }] });
  });
  it('000635 y 000665 comparten Contact → 000665 crea Lead distinto con referencia exacta; 64450509 intacto', async () => {
    const r = remote([lead(64450509)]); const d = database([['000635', 64450509]]);
    const out = await settle(resolveLeadForContrato(d.db, cfg, ctx()));
    expect(out).toEqual({ contactId: CONTACT, leadId: 9001, created: true });
    expect(r.posts).toHaveLength(1);
    expect(r.posts[0].custom_fields_values).toEqual([{ field_id: field, values: [{ value: '000665' }] }]);
    expect(r.patches).toHaveLength(0);
    expect(d.assigned.get('000665')).toBe(9001);
    expect(d.assigned.has('000635')).toBe(false);
  });
  it('asociación solo en kommo_envios también excluye el Lead', async () => {
    const r = remote([lead(64450509)]);
    const out = await settle(resolveLeadForContrato(database([], [['000635', 64450509]]).db, cfg, ctx()));
    expect(out.created).toBe(true); expect(r.posts).toHaveLength(1);
  });
  it('Lead libre y compatible sigue siendo reutilizable', async () => {
    const r = remote([lead(500)]);
    const out = await settle(resolveLeadForContrato(database().db, cfg, ctx()));
    expect(out).toEqual({ contactId: CONTACT, leadId: 500, created: false });
    expect(r.posts).toHaveLength(0);
  });
  it('un ocupado + un libre → se reutiliza el libre', async () => {
    const r = remote([lead(64450509), lead(501)]);
    expect((await settle(resolveLeadForContrato(database([['000635', 64450509]]).db, cfg, ctx()))).leadId).toBe(501);
    expect(r.posts).toHaveLength(0);
  });
  it('dos Leads libres → selector obligatorio, sin POST', async () => {
    const r = remote([lead(501), lead(502)]);
    await expect(settle(resolveLeadForContrato(database().db, cfg, ctx()))).rejects.toThrow(/varios Leads abiertos/);
    expect(r.posts).toHaveLength(0);
  });
  it('Lead del contrato actual con referencia exacta → reutilización idempotente', async () => {
    const r = remote([lead(64450509), lead(777, '000665')]);
    expect((await settle(resolveLeadForContrato(database([['000635', 64450509]]).db, cfg, ctx()))).leadId).toBe(777);
    expect(r.posts).toHaveLength(0);
  });
  it('Lead con referencia de otro contrato nunca se reutiliza ni se sobrescribe', async () => {
    const r = remote([lead(600, '000635')]);
    expect((await settle(resolveLeadForContrato(database().db, cfg, ctx()))).created).toBe(true);
    expect(r.patches).toHaveLength(0);
    expect(r.rows.find((x) => x.id === 600)!.custom_fields_values[0].values[0].value).toBe('000635');
  });
  it('asociaciones contradictorias → detener sin POST', async () => {
    const r = remote([lead(600, '000635')]);
    await expect(settle(resolveLeadForContrato(database([['000640', 600]]).db, cfg, ctx()))).rejects.toMatchObject({ code: 'IDENTITY_CONFLICT' });
    expect(r.posts).toHaveLength(0);
    expect(filtrarLeadsOcupados([lead(1)], '000665', ref, [{ lead_id: 1, numero_contrato: '000665' }, { lead_id: 1, numero_contrato: '000635' }]).tipo).toBe('conflicto');
  });
  it('resoluciones concurrentes / repetidas no duplican Leads', async () => {
    const r = remote([lead(64450509)]); const d = database([['000635', 64450509]]);
    const pair = await settle(Promise.all([resolveLeadForContrato(d.db, cfg, ctx()), resolveLeadForContrato(d.db, cfg, ctx())]));
    expect(pair.map((x) => x.leadId)).toEqual([9001, 9001]);
    expect((await settle(resolveLeadForContrato(d.db, cfg, ctx()))).leadId).toBe(9001);
    expect(r.posts).toHaveLength(1);
  });
  it('detección (sin contrato): Leads con referencia o asociación local no se sugieren', () => {
    const r = filtrarLeadsOcupados([lead(1, '000635'), lead(2), lead(3)], null, ref, [{ lead_id: 2, numero_contrato: '000640' }]);
    expect(r.tipo === 'ok' && r.libres.map((l) => l.id)).toEqual([3]);
  });
});
