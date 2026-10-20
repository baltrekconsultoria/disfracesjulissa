import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachFileToLead, addLeadNote, addLeadAttachmentNote, updateLeadFields,
  getLeadWithContacts, getLeadsDeContacto, getContact, getLeadStage, kommoFetch, createLead,
} from '../../supabase/functions/_shared/kommo';
import { adjuntarIdempotente, resolverArchivoEnvio } from '../../supabase/functions/_shared/envio-cola';

const cfg = { token: 'mock', subdomain: 'mock' };
const raw = (body: string | null, status = 200, ct = 'application/json') =>
  new Response(body, { status, headers: { 'Content-Type': ct } });
const json = (d: unknown, status = 200) => raw(JSON.stringify(d), status);
afterEach(() => { vi.unstubAllGlobals(); });

describe('FASE 2D-10: incidente real 000645 (PUT attach 200 vacío)', () => {
  it('upload + checkpoint ya persistidos y PUT attach 200 sin cuerpo → no lanza y continúa', async () => {
    const fileUuid = '3b6ee0d1-107c-4ec9-acba-f0ce9517606e';
    let attached = false;
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, opts: RequestInit = {}) => {
      calls.push(`${opts.method ?? 'GET'} ${url}`);
      if (opts.method === 'PUT') { attached = true; return raw('', 200, 'text/html'); }
      return json({ _embedded: { files: attached ? [{ file_uuid: fileUuid }] : [] } });
    }));
    // Checkpoint persistido (caso A): no hay upload ni consultas al Drive.
    const file = await resolverArchivoEnvio({} as any, cfg as any, { kommo_file_uuid: fileUuid, kommo_version_uuid: 'v' }, 'x.pdf');
    expect(file.uuid).toBe(fileUuid);
    const r = await adjuntarIdempotente((u) => attachFileToLead(cfg as any, 1, u), async () => attached, file.uuid);
    expect(r).toBe('adjuntado');
    expect(calls.filter((c) => c.startsWith('PUT'))).toHaveLength(1);
  });

  it('archivo ya vinculado → no repite el PUT (reanudación de 000645)', async () => {
    const attach = vi.fn();
    expect(await adjuntarIdempotente(attach, async () => true, 'f')).toBe('ya_adjunto');
    expect(attach).not.toHaveBeenCalled();
  });

  it('PUT attach 204 sin cuerpo → éxito', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
    await expect(attachFileToLead(cfg as any, 1, 'f')).resolves.toBeUndefined();
  });

  it('PUT attach 200 JSON válido → éxito', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ _embedded: { files: [{ file_uuid: 'f' }] } })));
    await expect(attachFileToLead(cfg as any, 1, 'f')).resolves.toBeUndefined();
  });

  it('PUT attach 200 con cuerpo no vacío y no JSON → sigue siendo respuesta inválida', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => raw('<html>proxy</html>', 200, 'text/html')));
    await expect(attachFileToLead(cfg as any, 1, 'f')).rejects.toMatchObject({ kind: 'invalid_response' });
  });

  it('PATCH Lead y notas 200 vacío → éxito', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => raw('', 200)));
    await expect(updateLeadFields(cfg as any, 1, [{ field_id: 1, value: 'x' }])).resolves.toBeUndefined();
    await expect(addLeadNote(cfg as any, 1, 't')).resolves.toBeUndefined();
    await expect(addLeadAttachmentNote(cfg as any, 1, { uuid: 'f', versionUuid: null }, 'x.pdf')).resolves.toBeUndefined();
  });
});

describe('FASE 2D-10: las lecturas y creaciones siguen estrictas', () => {
  it('GET Leads 200 vacío → error, nunca ausencia', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => raw('', 200)));
    await expect(getLeadsDeContacto(cfg as any, 7)).rejects.toMatchObject({ kind: 'invalid_response' });
    await expect(getLeadWithContacts(cfg as any, 7)).rejects.toMatchObject({ kind: 'invalid_response' });
    await expect(getLeadStage(cfg as any, 7)).rejects.toMatchObject({ kind: 'invalid_response' });
  });
  it('GET Contacto 200 inválido → error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => raw('no-json', 200)));
    await expect(getContact(cfg as any, 7)).rejects.toMatchObject({ kind: 'invalid_response' });
  });
  it('kommoFetch por defecto exige JSON en 200 vacío', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => raw('', 200)));
    await expect(kommoFetch(cfg as any, '/api/v4/leads/7')).rejects.toMatchObject({ kind: 'invalid_response' });
  });
  it('POST crear Lead 200 vacío → error (necesita el ID)', async () => {
    vi.stubGlobal('Deno', { env: { get: () => undefined } });
    vi.stubGlobal('fetch', vi.fn(async () => raw('', 200)));
    await expect(createLead(cfg as any, { name: 'x', contactId: 1 } as any)).rejects.toBeTruthy();
  });
});

describe('FASE 2D-10: errores no se convierten en éxito', () => {
  for (const status of [429, 500, 502, 504]) {
    it(`PUT attach ${status} vacío sigue reintentable`, async () => {
      vi.stubGlobal('fetch', vi.fn(async () => raw('', status)));
      await expect(attachFileToLead(cfg as any, 1, 'f')).rejects.toMatchObject({ status, retryable: true });
    });
  }
  it('PUT attach 403 vacío sigue no reintentable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => raw('', 403)));
    await expect(attachFileToLead(cfg as any, 1, 'f')).rejects.toMatchObject({ status: 403, retryable: false });
  });
  it('PATCH Lead 404 sigue determinista', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => raw('', 404)));
    await expect(updateLeadFields(cfg as any, 1, [{ field_id: 1, value: 'x' }])).rejects.toMatchObject({ status: 404, retryable: false });
  });
});
