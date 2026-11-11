import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { ModuleKind, transpileModule } from 'typescript';
import { z } from 'zod';

const mocks = vi.hoisted(() => ({ handler: null as null | ((req: Request) => Promise<Response>), patch: vi.fn() }));

beforeEach(() => {
  vi.resetModules();
  mocks.patch.mockReset();
  const from = (table: string) => ({
    insert: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: 'event-1', estado: 'procesando' }, error: null }) }) }),
    update: (value: unknown) => ({ eq: async () => ({ data: null, error: null, value }) }),
    select: () => {
      let eqCount = 0;
      const q: any = {
        eq: () => ++eqCount === 2 ? Promise.resolve({ data: [{ cliente_id: 'client-1' }], error: null }) : q,
        neq: () => q,
      };
      return q;
    },
  });
  const source = readFileSync('supabase/functions/kommo-cumpleanos-respuesta/index.ts', 'utf8');
  const compiled = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS } }).outputText;
  const dependencies: Record<string, unknown> = {
    'npm:@supabase/supabase-js@2': { createClient: () => ({ from }) },
    'npm:zod@3.23.8': { z },
    '../_shared/cumpleanos.ts': { parseFechaCumpleanos: (v: string) => v === '29/02' ? { dia: 29, mes: 2, texto: v } : null, esRespuestaCumpleanos: () => true },
    '../_shared/kommo.ts': {
      getKommoConfig: () => ({}), getLeadWithContacts: async () => ({ _embedded: { contacts: [{ id: 7, is_main: true }] } }),
      leadPerteneceAContacto: () => true, mainContactDecision: () => ({ contactId: 7 }), updateContactFields: mocks.patch,
    },
  };
  const DenoMock = { env: { get: (name: string) => ({ KOMMO_CUMPLEANOS_WEBHOOK_TOKEN: 'secret', KOMMO_CONTACT_FIELD_CUMPLEANOS_DDMM: '99', SUPABASE_URL: 'http://test', SUPABASE_SERVICE_ROLE_KEY: 'service' } as Record<string, string>)[name] }, serve: (handler: any) => { mocks.handler = handler; } };
  new Function('require', 'Deno', 'exports', compiled)((name: string) => dependencies[name], DenoMock, {});
});

describe('webhook de cumpleaños simulado', () => {
  it('requiere el token interno antes de procesar', async () => {
    const res = await mocks.handler!(new Request('http://test', { method: 'POST', body: '{}' }));
    expect(res.status).toBe(401);
    expect(mocks.patch).not.toHaveBeenCalled();
  });

  it('bloquea si Lead/Contacto no pueden vincularse a un cliente local único', async () => {
    const res = await mocks.handler!(new Request('http://test', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-kommo-cumpleanos-token': 'secret' },
      body: JSON.stringify({ message_id: 'message-123', lead_id: 1, contact_id: 7, tipo_respuesta: 'fecha', respuesta: '29/02', consentimiento_version: 'v1' }),
    }));
    const body = await res.json();
    expect({ status: res.status, body }).toMatchObject({ status: 403, body: { code: 'LOCAL_CLIENT_MISMATCH' } });
    expect(mocks.patch).not.toHaveBeenCalled();
  });
});
