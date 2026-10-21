import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getLeadsDeContacto, getContactLeadsPaginated, mainContactDecision, mainContactId, logicalEndpoint, kommoFetch, setKommoCallLogger, type KommoCallLog } from '../../supabase/functions/_shared/kommo';
import { clasificarLeadsAbiertos } from '../../supabase/functions/_shared/lead-vinculo';
import { persistLeadIdCas, reconciliarLeadConocido } from '../../supabase/functions/_shared/lead-cas';
import { withCrmClaim, CRM_CLAIM_TTL_MS } from '../../supabase/functions/_shared/crm-claim';
import { codigoError, crmError } from '../../supabase/functions/_shared/error-codes';
import { assertWorkerVigente, claimEnvio, estadoCheckpoints, marcarError, primerPasoPendiente, procesarLote, rescatarColgados } from '../../supabase/functions/_shared/envio-cola';

/* ------------------------- base de datos en memoria ------------------------- */
type Row = Record<string, any>;
function getPath(row: Row, col: string): unknown {
  if (!col.includes('->')) return row[col];
  const [base, ...rest] = col.split(/->>?/);
  return rest.reduce<any>((acc, k) => (acc == null ? undefined : acc[k]), row[base]);
}
function fakeDb(tables: Record<string, Row[]>, opts: { pk?: Record<string, string> } = {}) {
  const pk = { app_internal_config: 'key', ...(opts.pk ?? {}) };
  const db = {
    tables,
    from(table: string) {
      const rows = (tables[table] ??= []);
      const filters: ((r: Row) => boolean)[] = [];
      let mode: 'select' | 'update' | 'delete' = 'select'; let patch: Row | null = null; let returning = false;
      const run = () => {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (mode === 'update') { hit.forEach((r) => Object.assign(r, structuredClone(patch))); return { data: returning ? hit.map((r) => ({ ...r })) : null, error: null }; }
        if (mode === 'delete') { hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { data: null, error: null }; }
        return { data: hit.map((r) => structuredClone(r)), error: null };
      };
      const c: any = {
        select: () => { if (mode !== 'select') returning = true; return c; },
        eq: (k: string, v: unknown) => { filters.push((r) => getPath(r, k) === v); return c; },
        neq: (k: string, v: unknown) => { filters.push((r) => getPath(r, k) !== v); return c; },
        in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(getPath(r, k))); return c; },
        lt: (k: string, v: any) => { filters.push((r) => (getPath(r, k) as any) < v); return c; },
        is: (k: string, v: unknown) => { filters.push((r) => (getPath(r, k) ?? null) === v); return c; },
        not: (k: string, op: string, v: unknown) => { filters.push((r) => (op === 'is' ? (getPath(r, k) ?? null) !== v : true)); return c; },
        order: () => c,
        update: (p: Row) => { mode = 'update'; patch = p; return c; },
        delete: () => { mode = 'delete'; return c; },
        insert: async (row: Row) => {
          const key = (pk as any)[table];
          if (key && rows.some((r) => r[key] === row[key])) return { error: { code: '23505' } };
          rows.push(structuredClone(row)); return { error: null };
        },
        maybeSingle: async () => { const r = run(); const d = Array.isArray(r.data) ? r.data[0] ?? null : r.data; return { data: d, error: null }; },
        then: (res: any, rej: any) => Promise.resolve(run()).then(res, rej),
      };
      return c;
    },
    storage: { from: () => ({ download: async () => ({ data: null, error: { message: 'no' } }) }) },
  };
  return db;
}

const cfg = { token: 'SECRET_TOKEN', subdomain: 'mock' };
beforeEach(() => { vi.stubGlobal('Deno', { env: { get: (k: string) => ({ KOMMO_SUBDOMAIN: 'mock', KOMMO_ACCESS_TOKEN: 'SECRET_TOKEN' } as Record<string, string>)[k] } }); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

/* --------------------------- B. Contact → Leads ---------------------------- */
describe('Fase 2E — relación oficial Contacto → Leads', () => {
  const lead = (id: number, contact = 7, extra: Row = {}) => ({ id, pipeline_id: 100, status_id: 5, _embedded: { contacts: [{ id: contact, is_main: true }] }, ...extra });
  function api(rel: number[], returned: Row[]) {
    const fetch = vi.fn(async (url: string) => Response.json(String(url).includes('/contacts/7')
      ? { id: 7, _embedded: { leads: rel.map((id) => ({ id })) } }
      : { _embedded: { leads: returned } }));
    vi.stubGlobal('fetch', fetch); return fetch;
  }
  it('filtro defectuoso: Leads de otros Contactos en la respuesta se descartan', async () => {
    const f = api([1], [lead(1), lead(2, 8), lead(3, 9)]);
    expect((await getLeadsDeContacto(cfg, 7)).map((l) => l.id)).toEqual([1]);
    expect(f.mock.calls.every((c) => !String(c[0]).includes('contacts_ids'))).toBe(true);
  });
  it('0 Leads reales → ninguno', async () => {
    api([], [lead(2, 8), lead(3, 8)]);
    expect(clasificarLeadsAbiertos(await getContactLeadsPaginated(cfg, 7), 100).tipo).toBe('ninguno');
  });
  it('1 Lead abierto real → unico aunque Kommo devuelva otros ajenos', async () => {
    api([1], [lead(1), lead(2, 8)]);
    expect(clasificarLeadsAbiertos(await getContactLeadsPaginated(cfg, 7), 100).tipo).toBe('unico');
  });
  it('2+ Leads abiertos reales → varios', async () => {
    api([1, 2], [lead(1), lead(2)]);
    expect(clasificarLeadsAbiertos(await getContactLeadsPaginated(cfg, 7), 100).tipo).toBe('varios');
  });
  it('Lead relacionado cuya relación inversa excluye al Contacto → falla cerrado', async () => {
    api([1], [lead(1, 8)]);
    await expect(getLeadsDeContacto(cfg, 7)).rejects.toThrow(/inconsistente/);
  });
});

/* ------------------------ C. CAS y reconciliación ------------------------- */
describe('Fase 2E — CAS de alquileres.kommo_lead_id', () => {
  const rows = (...leads: (number | null)[]) => ({ alquileres: leads.map((l, i) => ({ id: `a${i}`, numero_contrato: '000700', kommo_lead_id: l })) });
  it('NULL → X persiste en todas las filas del contrato', async () => {
    const db = fakeDb(rows(null, null));
    await persistLeadIdCas(db, '000700', 10);
    expect(db.tables.alquileres.map((r) => r.kommo_lead_id)).toEqual([10, 10]);
  });
  it('X → X éxito idempotente', async () => {
    const db = fakeDb(rows(10, null));
    await expect(persistLeadIdCas(db, '000700', 10)).resolves.toBeUndefined();
    expect(db.tables.alquileres.map((r) => r.kommo_lead_id)).toEqual([10, 10]);
  });
  it('X → Y conflicto sin sobrescribir', async () => {
    const db = fakeDb(rows(10, 10));
    await expect(persistLeadIdCas(db, '000700', 11)).rejects.toMatchObject({ code: 'IDENTITY_CONFLICT' });
    expect(db.tables.alquileres.map((r) => r.kommo_lead_id)).toEqual([10, 10]);
  });
  it('filas con Leads distintos → integridad rota', async () => {
    const db = fakeDb(rows(10, 11));
    await expect(persistLeadIdCas(db, '000700', 10)).rejects.toThrow(/Integridad rota/);
  });
});

describe('Fase 2E — reconciliación kommo_envios ↔ alquileres', () => {
  const db = (alq: (number | null)[], cola: (number | null)[], contactos: (number | null)[] = []) => fakeDb({
    alquileres: alq.map((l) => ({ numero_contrato: 'C', kommo_lead_id: l })),
    kommo_envios: cola.map((l, i) => ({ numero_contrato: 'C', kommo_lead_id: l, kommo_contact_id: contactos[i] ?? null })),
  });
  it('todos NULL → resolver', async () => expect(await reconciliarLeadConocido(db([null], [null]), 'C')).toMatchObject({ leadId: null, fuente: 'ninguna' }));
  it('X consistente → usar X', async () => expect(await reconciliarLeadConocido(db([5, 5], [5, null], [7]), 'C')).toMatchObject({ leadId: 5, contactId: 7, fuente: 'consistente' }));
  it('X en alquileres + NULL en cola → adoptar', async () => expect(await reconciliarLeadConocido(db([5], [null]), 'C')).toMatchObject({ leadId: 5, fuente: 'alquileres' }));
  it('X en cola + NULL alquileres → requiere validación (fuente cola)', async () => expect(await reconciliarLeadConocido(db([null], [5]), 'C')).toMatchObject({ leadId: 5, fuente: 'cola' }));
  it('X vs Y → conflicto', async () => expect(reconciliarLeadConocido(db([5], [6]), 'C')).rejects.toMatchObject({ code: 'IDENTITY_CONFLICT' }));
  it('varios Leads en alquileres → integridad rota (sin limit(1))', async () => expect(reconciliarLeadConocido(db([5, 6], []), 'C')).rejects.toThrow(/Inconsistencia/));
  it('varios Leads en la cola → integridad rota', async () => expect(reconciliarLeadConocido(db([], [5, 6]), 'C')).rejects.toThrow(/varios Leads/));
});

/* ------------------------------ D. Claims ------------------------------ */
describe('Fase 2E — claims CRM con expiración y fencing', () => {
  const claim = (phase: string, expiresInMs: number, generation = 1) => JSON.stringify({ owner: 'old', generation, contrato: 'C', acquired_at: new Date().toISOString(), expires_at: new Date(Date.now() + expiresInMs).toISOString(), phase });
  it('claim pre-remoto expirado (crash antes del POST) se toma con nueva generación', async () => {
    const db = fakeDb({ app_internal_config: [{ key: 'crm_claim:cliente:cli', value: claim('pre_remote', -1000) }] });
    expect(await withCrmClaim(db, 'cli', 'C', async () => 42)).toBe(42);
    expect(db.tables.app_internal_config).toHaveLength(0);
  });
  it('claim con POST intentado NUNCA expira automáticamente', async () => {
    const db = fakeDb({ app_internal_config: [{ key: 'crm_claim:cliente:cli', value: claim('remote_attempted', -CRM_CLAIM_TTL_MS * 10) }] });
    const run = vi.fn();
    await expect(withCrmClaim(db, 'cli', 'C', run)).rejects.toMatchObject({ code: 'CLAIM_BUSY' });
    expect(run).not.toHaveBeenCalled();
  });
  it('claim heredado sin expiración no es tomable', async () => {
    const db = fakeDb({ app_internal_config: [{ key: 'crm_claim:contrato:C', value: JSON.stringify({ owner: 'legacy', contrato: 'C', started_at: 'x' }) }] });
    await expect(withCrmClaim(db, 'cli', 'C', async () => 1)).rejects.toMatchObject({ code: 'CLAIM_BUSY' });
  });
  it('claim vigente de otro dueño no se toma ni se libera', async () => {
    const value = claim('pre_remote', 60_000);
    const db = fakeDb({ app_internal_config: [{ key: 'crm_claim:contrato:C', value }] });
    await expect(withCrmClaim(db, 'cli', 'C', async () => 1)).rejects.toMatchObject({ code: 'CLAIM_BUSY' });
    expect(db.tables.app_internal_config.find((r) => r.key === 'crm_claim:contrato:C')?.value).toBe(value);
  });
  it('worker antiguo cuyo claim fue tomado no puede hacer POST (STALE_WORKER)', async () => {
    const db = fakeDb({});
    const post = vi.fn();
    await expect(withCrmClaim(db, 'cli', 'C', async (mark) => {
      // Otro worker tomó legítimamente la clave (generación nueva).
      db.tables.app_internal_config.forEach((r) => { r.value = claim('pre_remote', 60_000, 9); });
      await mark(); post();
    })).rejects.toMatchObject({ code: 'STALE_WORKER' });
    expect(post).not.toHaveBeenCalled();
  });
});

/* ------------------- F/G. Fencing, retry manual, checkpoints ------------------- */
const envio = (extra: Row = {}) => ({ id: 'e1', numero_contrato: 'X1', tipo: 'ACEPTADO', estado: 'error', intentos: 3, reintentable: false, proximo_intento_at: null, ultimo_intento_at: '2026-10-20T10:00:00.000Z', respuesta: { caso: 'X' }, pdf_path: 'X1/ACEPTADO.pdf', ...extra });

describe('Fase 2E — worker fencing en kommo_envios', () => {
  it('rescate de colgado invalida al worker anterior', async () => {
    const db = fakeDb({ kommo_envios: [envio({ estado: 'pendiente', reintentable: true, intentos: 0, ultimo_intento_at: null })] });
    const viejo = await claimEnvio(db, 'e1');
    expect(viejo?._worker.generation).toBe(1);
    db.tables.kommo_envios[0].ultimo_intento_at = '2000-01-01T00:00:00.000Z';
    expect(await rescatarColgados(db)).toBe(1);
    expect(db.tables.kommo_envios[0].respuesta.worker).toMatchObject({ token: null, generation: 2 });
    await expect(assertWorkerVigente(db, viejo)).rejects.toMatchObject({ code: 'STALE_WORKER' });
  });
  it('worker rescatado: el nuevo dueño continúa y el antiguo no puede marcar error', async () => {
    const db = fakeDb({ kommo_envios: [envio({ estado: 'pendiente', reintentable: true, intentos: 0, ultimo_intento_at: null })] });
    const viejo = await claimEnvio(db, 'e1');
    db.tables.kommo_envios[0].ultimo_intento_at = '2000-01-01T00:00:00.000Z';
    await rescatarColgados(db);
    const nuevo = await claimEnvio(db, 'e1');
    expect(nuevo?._worker.generation).toBe(3);
    await expect(assertWorkerVigente(db, nuevo)).resolves.toBeUndefined();
    await marcarError(db, 'e1', 1, new Error('tarde'), { envio: viejo });
    expect(db.tables.kommo_envios[0].estado).toBe('procesando');
  });
  it('dos reclamos simultáneos no ganan ambos', async () => {
    const db = fakeDb({ kommo_envios: [envio({ estado: 'pendiente', intentos: 0 })] });
    const [a, b] = await Promise.all([claimEnvio(db, 'e1'), claimEnvio(db, 'e1')]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
  });
});

describe('Fase 2E — reintento manual controlado de una sola fila', () => {
  it('no resetea intentos, no activa reintento y registra auditoría', async () => {
    const db = fakeDb({ kommo_envios: [envio({ intentos: 5 })] });
    const e = await claimEnvio(db, 'e1', { modo: 'manual_controlado', userId: 'u1' });
    expect(e).not.toBeNull();
    const row = db.tables.kommo_envios[0];
    expect(row.intentos).toBe(5); expect(row.reintentable).toBe(false);
    expect(row.respuesta.manual_intentos).toBe(1); expect(row.respuesta.manual_log[0]).toMatchObject({ user_id: 'u1' });
  });
  it('fallo manual queda congelado con intentos históricos preservados y código estructurado', async () => {
    // Contrato vigente (la defensa de anulados de 2F-4J corta antes si no hay alquileres).
    const db = fakeDb({ kommo_envios: [envio({ intentos: 2 })], alquileres: [{ id: 'a1', numero_contrato: 'X1', estado: 'activo' }] });
    const [r] = await procesarLote(db, ['e1'], { modo: 'manual_controlado' });
    const row = db.tables.kommo_envios[0];
    expect(r.ok).toBe(false);
    expect(row).toMatchObject({ estado: 'error', intentos: 2, reintentable: false, proximo_intento_at: null });
    expect(row.respuesta.error_code).toBe('MANUAL_REVIEW');
    expect(row.respuesta.caso).toBe('X');
  });
  it('manual rescatado queda congelado (no vuelve a la cola automática)', async () => {
    const db = fakeDb({ kommo_envios: [envio()] });
    await claimEnvio(db, 'e1', { modo: 'manual_controlado' });
    db.tables.kommo_envios[0].ultimo_intento_at = '2000-01-01T00:00:00.000Z';
    await rescatarColgados(db);
    expect(db.tables.kommo_envios[0]).toMatchObject({ estado: 'error', reintentable: false });
  });
  it('error de identidad en modo automático no se reprograma', async () => {
    const db = fakeDb({ kommo_envios: [envio()] });
    await marcarError(db, 'e1', 1, crmError('IDENTITY_CONFLICT', 'x'), { envio: db.tables.kommo_envios[0] });
    expect(db.tables.kommo_envios[0]).toMatchObject({ reintentable: false, proximo_intento_at: null });
  });
});

describe('Fase 2E — checkpoints de archivo y reanudación', () => {
  it('estado formal de checkpoints y primer paso pendiente', () => {
    const e = envio({ kommo_file_uuid: 'f', kommo_version_uuid: 'v', respuesta: { checkpoints: { file_linked: 't', note_attachment: 't' } } });
    expect(estadoCheckpoints(e)).toEqual(['pdf_local', 'file_created', 'version_created', 'file_linked', 'note_attachment']);
    expect(primerPasoPendiente(e)).toBe('note_summary');
    expect(primerPasoPendiente(envio({ respuesta: {} }))).toBe('file_linked');
    expect(estadoCheckpoints(envio({ estado: 'enviado_kommo' }))).toContain('complete');
  });
});

/* ------------------------------ H. mainContact ------------------------------ */
describe('Fase 2E — mainContact del inbound', () => {
  it('main=true único → aceptar', () => expect(mainContactId({ _embedded: { contacts: [{ id: 1 }, { id: 2, is_main: true }] } })).toBe(2));
  it('un solo contacto relacionado → aceptar', () => expect(mainContactDecision({ _embedded: { contacts: [{ id: 3 }] } })).toEqual({ contactId: 3, motivo: 'unico' }));
  it('varios sin principal → ambiguo (nunca el primero)', () => expect(mainContactDecision({ _embedded: { contacts: [{ id: 1 }, { id: 2 }] } })).toEqual({ contactId: null, motivo: 'ambiguo' }));
  it('varios principales → ambiguo', () => expect(mainContactId({ _embedded: { contacts: [{ id: 1, is_main: true }, { id: 2, is_main: true }] } })).toBeNull());
});

/* -------------------------- I. errores y observabilidad -------------------------- */
describe('Fase 2E — modelo de error y observabilidad', () => {
  it('códigos estructurados sin comparar textos', () => {
    expect(codigoError(Object.assign(new Error('?'), { kind: 'timeout' }))).toBe('API_TEMPORARY');
    expect(codigoError(Object.assign(new Error('?'), { kind: 'invalid_response' }))).toBe('API_INVALID_RESPONSE');
    expect(codigoError(Object.assign(new Error('?'), { uncertain: true }))).toBe('REMOTE_CREATION_UNCERTAIN');
    expect(codigoError(crmError('MULTIPLE_LEADS', 'varios'))).toBe('MULTIPLE_LEADS');
    expect(codigoError(new Error('Creación CRM incierta'))).toBe('MANUAL_REVIEW');
  });
  it('registro seguro: endpoint lógico, estado, modo y duración; nunca token ni query', async () => {
    const logs: KommoCallLog[] = []; setKommoCallLogger((e) => logs.push(e));
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 200, headers: { 'content-type': 'text/html', 'x-request-id': 'req-1' } })));
    await kommoFetch(cfg, '/api/v4/leads/64478853/files?x=secret', { method: 'PUT', body: '[]' }, 'empty_allowed');
    expect(logs[0]).toMatchObject({ method: 'PUT', endpoint: '/api/v4/leads/:id/files', status: 200, content_type: 'text/html', mode: 'empty_allowed', result: 'empty', request_id: 'req-1' });
    expect(JSON.stringify(logs)).not.toMatch(/SECRET_TOKEN|secret|64478853/);
    expect(logicalEndpoint('/api/v4/contacts/7?with=leads')).toBe('/api/v4/contacts/:id');
  });
});

/* ------------- 2F-4L. Botón «Reintentar»: sin mutación para anulados / NO_ENVIAR ------------- */
import { readFileSync } from 'node:fs';
import { verificarElegibilidadEnvio } from '../../supabase/functions/_shared/elegibilidad-envio';
import { envíosPendientes } from '../../supabase/functions/_shared/envio-cola';

describe('Fase 2F-4L — reintento manual protege el historial', () => {
  const r649 = () => envio({ id: 'e649', numero_contrato: '000649', intentos: 5, reintentable: false, respuesta: { caso: 'A' } });
  const r673 = () => envio({ id: 'e673', numero_contrato: '000673', intentos: 1, reintentable: false, respuesta: { no_enviar: { motivo: 'PRUEBA' } } });

  it('000649 anulado (5 intentos) → rechazo sin cambios', async () => {
    const db = fakeDb({ kommo_envios: [r649()], alquileres: [{ numero_contrato: '000649', estado: 'anulado' }, { numero_contrato: '000649', estado: 'anulado' }] });
    const antes = structuredClone(db.tables.kommo_envios[0]);
    expect((await verificarElegibilidadEnvio(db, 'e649')).ok).toBe(false);
    const [r] = await procesarLote(db, ['e649'], { modo: 'manual_controlado' });
    expect(r).toMatchObject({ ok: false, code: 'CONTRACT_ANNULLED' });
    expect(db.tables.kommo_envios[0]).toEqual(antes);
  });
  it('000673 NO_ENVIAR (1 intento, congelado) → rechazo sin cambios', async () => {
    const db = fakeDb({ kommo_envios: [r673()], alquileres: [{ numero_contrato: '000673', estado: 'activo' }] });
    const antes = structuredClone(db.tables.kommo_envios[0]);
    const [r] = await procesarLote(db, ['e673'], { modo: 'manual_controlado' });
    expect(r.code).toBe('SEND_EXCLUDED');
    expect(db.tables.kommo_envios[0]).toEqual(antes);
    expect(db.tables.kommo_envios[0]).toMatchObject({ intentos: 1, reintentable: false });
  });
  it('contrato mixto → rechazo sin mutación', async () => {
    const db = fakeDb({ kommo_envios: [envio()], alquileres: [{ numero_contrato: 'X1', estado: 'activo' }, { numero_contrato: 'X1', estado: 'anulado' }] });
    const antes = structuredClone(db.tables.kommo_envios[0]);
    const [r] = await procesarLote(db, ['e1'], { modo: 'manual_controlado' });
    expect(r.code).toBe('CONTRACT_STATE_MIXED');
    expect(db.tables.kommo_envios[0]).toEqual(antes);
  });
  it('anulado durante la operación (tras el claim) → fila restaurada exactamente', async () => {
    const alq = [{ numero_contrato: 'X1', estado: 'activo' }];
    const db = fakeDb({ kommo_envios: [envio({ intentos: 3 })], alquileres: alq });
    const antes = structuredClone(db.tables.kommo_envios[0]);
    const origFrom = db.from.bind(db);
    let lecturas = 0;
    (db as any).from = (t: string) => { if (t === 'alquileres' && ++lecturas === 2) alq[0].estado = 'anulado'; return origFrom(t); };
    const [r] = await procesarLote(db, ['e1'], { modo: 'manual_controlado' });
    expect(r.code).toBe('CONTRACT_ANNULLED');
    expect(db.tables.kommo_envios[0]).toEqual(antes);
  });
  it('contrato vigente: intento manual sin borrar el historial de intentos', async () => {
    const db = fakeDb({ kommo_envios: [envio({ intentos: 5, reintentable: true })], alquileres: [{ id: 'a1', numero_contrato: 'X1', estado: 'activo' }] });
    await procesarLote(db, ['e1'], { modo: 'manual_controlado', userId: 'u1' });
    const row = db.tables.kommo_envios[0];
    expect(row.intentos).toBe(5);
    expect(row.respuesta.manual_log.at(-1)).toMatchObject({ user_id: 'u1' });
  });
  it('invocación directa: el servicio valida antes de escribir y ya no reinicia intentos', () => {
    const src = readFileSync('supabase/functions/kommo-send-contrato/index.ts', 'utf8');
    expect(src).not.toMatch(/intentos:\s*0/);
    expect(src).not.toMatch(/reintentable:\s*true/);
    const i = src.indexOf('verificarElegibilidadEnvio(admin, data.id)');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(src.indexOf("procesarLote(admin, [data.id]"));
  });
  it('envíos agotados (5/5 reintentables) siguen fuera del selector', async () => {
    const db = fakeDb({ kommo_envios: [envio({ id: 'old', estado: 'error', reintentable: true, intentos: 5, proximo_intento_at: null })], alquileres: [{ numero_contrato: 'X1', estado: 'devuelto' }] });
    (db as any).from('kommo_envios'); // asegura tabla
    const orig = db.from.bind(db);
    (db as any).from = (t: string) => { const c = orig(t); c.or = () => c; c.limit = () => c; return c; };
    expect(await envíosPendientes(db, 10)).toEqual([]);
  });
});
