import { describe, expect, it, vi, afterEach } from 'vitest';
import { resolveContactIdentity } from '../../supabase/functions/_shared/contact-resolver';
import { findOrCreateContact, normalizePhone, getLeadsDeContacto } from '../../supabase/functions/_shared/kommo';

const contact = (id: number, dni?: string, phones: string[] = []) => ({ id, custom_fields_values: [
  { field_id: 3904833, values: dni ? [{ value: dni }] : [] },
  { field_code: 'PHONE', values: phones.map((value) => ({ value })) },
] });
const input = { dni: 'QA123456', telefono: '912345678' };
function ports(contacts: unknown[]) { return { get: vi.fn(async (id: number) => contact(id)),
  search: vi.fn(async () => contacts), normalizePhone, dniFieldId: 3904833 }; }

describe('Fase 2B contact resolver', () => {
  it('C1 known contact exists: validates ID without identifier search', async () => {
    const p = ports([]);
    expect(await resolveContactIdentity({ ...input, kommo_contact_id: 15 }, p)).toEqual({ tipo: 'unico', contact_id: 15 });
    expect(p.get).toHaveBeenCalledWith(15); expect(p.search).not.toHaveBeenCalled();
  });
  it('C2 unique document: exact uppercase comparison, ignores fuzzy result', async () => {
    expect(await resolveContactIdentity({ dni: ' qa 123456 ' }, ports([contact(1, 'QA123456'), contact(2, 'QA1234567')]))).toEqual({ tipo: 'unico', contact_id: 1 });
  });
  it('C3 unique phone: examines every PHONE value', async () => {
    expect(await resolveContactIdentity({ telefono: '912345678' }, ports([contact(3, undefined, ['999999999', '+51 912 345 678'])]))).toEqual({ tipo: 'unico', contact_id: 3 });
  });
  it('C4 document and phone identify the same contact', async () => {
    expect(await resolveContactIdentity(input, ports([contact(4, input.dni, [input.telefono])]))).toEqual({ tipo: 'unico', contact_id: 4 });
  });
  it('C5 different identities conflict', async () => {
    expect(await resolveContactIdentity(input, ports([contact(5, input.dni), contact(6, undefined, [input.telefono])]))).toEqual({ tipo: 'conflicto', candidatos: [5, 6] });
  });
  it('C6 duplicate document is ambiguous', async () => {
    expect(await resolveContactIdentity(input, ports([contact(6, input.dni), contact(7, input.dni)]))).toMatchObject({ tipo: 'ambiguo', candidatos: [6, 7] });
  });
  it('C7 duplicate phone is ambiguous even with one exact document', async () => {
    expect(await resolveContactIdentity(input, ports([contact(7, input.dni, [input.telefono]), contact(8, undefined, [input.telefono])]))).toMatchObject({ tipo: 'ambiguo' });
  });
  it('C8 no candidates: no creation port exists', async () => {
    expect(await resolveContactIdentity(input, ports([contact(9, 'OTHER')]))).toEqual({ tipo: 'sin_candidatos' });
  });
  it('missing known contact and failed search do not fall back to creation', async () => {
    const p = ports([]); p.get.mockResolvedValue({ id: 0 } as never);
    await expect(resolveContactIdentity({ kommo_contact_id: 10 }, p)).rejects.toThrow(/no se creará otro/);
    p.search.mockRejectedValue(new Error('timeout'));
    await expect(resolveContactIdentity(input, p)).rejects.toThrow('timeout');
  });
});

describe('Fase 2B contract contact API (all fetches mocked)', () => {
  afterEach(() => vi.unstubAllGlobals());
  function mockApi(initial: unknown[]) {
    let rows = initial;
    let creates = 0;
    const requests: { url: string; method: string }[] = [];
    vi.stubGlobal('Deno', { env: { get: (key: string) => key === 'KOMMO_FIELD_DNI' ? '3904833' : undefined } });
    vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit = {}) => {
      const method = options.method ?? 'GET'; requests.push({ url, method });
      if (method === 'POST') { creates++; rows = [contact(20, input.dni, [input.telefono])]; }
      return new Response(JSON.stringify({ _embedded: { contacts: rows } }), { status: 200 });
    }));
    return { requests, creates: () => creates };
  }
  it('R1 no candidates creates once; subsequent call finds exact created identity', async () => {
    const api = mockApi([]);
    expect(await findOrCreateContact({ token: 'mock', subdomain: 'mock' }, { ...input, nombre: 'QA' })).toBe(20);
    expect(await findOrCreateContact({ token: 'mock', subdomain: 'mock' }, { ...input, nombre: 'QA' })).toBe(20);
    expect(api.creates()).toBe(1);
  });
  it('R2 existing unique contact is reused without PATCH or POST', async () => {
    const api = mockApi([contact(21, input.dni, [input.telefono])]);
    expect(await findOrCreateContact({ token: 'mock', subdomain: 'mock' }, { ...input, nombre: 'QA' })).toBe(21);
    expect(api.requests.every((r) => r.method === 'GET')).toBe(true);
  });
  it('R3 multiple candidates never select first or create', async () => {
    const api = mockApi([contact(21, input.dni), contact(22, input.dni)]);
    await expect(findOrCreateContact({ token: 'mock', subdomain: 'mock' }, { ...input, nombre: 'QA' })).rejects.toThrow(/más de una identidad/);
    expect(api.creates()).toBe(0);
    expect(api.requests.some((r) => new URL(r.url).searchParams.get('limit') === '1')).toBe(false);
  });
  it('R4 conflicting identifiers never create', async () => {
    const api = mockApi([contact(21, input.dni), contact(22, undefined, [input.telefono])]);
    await expect(findOrCreateContact({ token: 'mock', subdomain: 'mock' }, { ...input, nombre: 'QA' })).rejects.toThrow(/más de una identidad/);
    expect(api.creates()).toBe(0);
  });
  it('search reads subsequent pages rather than accepting the first unique result', async () => {
    vi.stubGlobal('Deno', { env: { get: (key: string) => key === 'KOMMO_FIELD_DNI' ? '3904833' : undefined } });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify({
      _embedded: { contacts: [contact(new URL(url).searchParams.get('page') === '1' ? 1 : 2, input.dni)] },
      _links: new URL(url).searchParams.get('page') === '1' ? { next: { href: 'next' } } : {},
    }))));
    await expect(findOrCreateContact({ token: 'mock', subdomain: 'mock' }, { dni: input.dni, nombre: 'QA' })).rejects.toThrow(/más de una identidad/);
  });
  it('lead lookup reads contacts with more than 50 lead references', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('/contacts/') ?
      { id: 1, _embedded: { leads: Array.from({ length: 51 }, (_, i) => ({ id: i + 1 })) } } :
      { _embedded: { leads: new URL(url).searchParams.getAll('filter[id][]').map((id) => ({ id: Number(id) })) } }))));
    expect(await getLeadsDeContacto({ token: 'mock', subdomain: 'mock' }, 1)).toHaveLength(51);
  });
  it('incomplete lead lookup fails closed instead of treating missing leads as zero', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('/contacts/') ?
      { id: 1, _embedded: { leads: [{ id: 1 }, { id: 2 }] } } : { _embedded: { leads: [{ id: 1 }] } }))));
    await expect(getLeadsDeContacto({ token: 'mock', subdomain: 'mock' }, 1)).rejects.toThrow(/todos los Leads/);
  });
});