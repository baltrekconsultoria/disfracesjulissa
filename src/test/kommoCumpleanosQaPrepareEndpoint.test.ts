import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const createClient = vi.hoisted(() => vi.fn(() => {
  throw new Error('The rejected request must not create a Supabase client');
}));
vi.mock('@supabase/supabase-js', () => ({ createClient }));

const LEAD_ID = 65255419;
const SECRET = 'synthetic-kommo-qa-widget-secret-for-tests';
const CLAIMS = {
  account_id: 321,
  subdomain: 'synthetic-qa',
  entity_type: 'leads',
  entity_id: LEAD_ID,
  client_uid: 'test-widget-uid',
};
const RETURN_URL = 'https://synthetic-qa.kommo.com/api/v4/salesbot/1/continue/2';

function signedToken(claims = CLAIMS, secret = SECRET) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const content = `${header}.${payload}`;
  return `${content}.${createHmac('sha256', secret).update(content).digest('base64url')}`;
}

const fetchMock = vi.fn(() => { throw new Error('Unexpected network request'); });
const env = new Map<string, string>();
let handle: (req: Request) => Promise<Response>;

function post(raw: string) {
  return handle(new Request('https://test.invalid/kommo-cumpleanos-qa-preparar', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw,
  }));
}

function body(leadId: unknown, token = signedToken(), returnUrl = RETURN_URL) {
  return { token, data: { purpose: 'qa_prepare_attempt', lead_id: leadId }, return_url: returnUrl };
}

describe('POST kommo-cumpleanos-qa-preparar', () => {
  beforeAll(async () => {
    vi.stubGlobal('Deno', {
      env: { get: (key: string) => env.get(key) },
      serve: (handler: typeof handle) => { handle = handler; },
    });
    await import('../../supabase/functions/kommo-cumpleanos-qa-preparar/index');
  });

  beforeEach(() => {
    createClient.mockClear();
    fetchMock.mockClear();
    env.set('KOMMO_ACCOUNT_ID', String(CLAIMS.account_id));
    env.set('KOMMO_SUBDOMAIN', CLAIMS.subdomain);
    env.set('KOMMO_SALESBOT_WIDGET_CLIENT_UID', CLAIMS.client_uid);
    env.set('KOMMO_SALESBOT_WIDGET_SECRET', SECRET);
    env.set('KOMMO_CUMPLEANOS_QA_ENABLED', 'false');
    env.set('KOMMO_CUMPLEANOS_QA_LEADS', String(LEAD_ID));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    expect(createClient).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  afterAll(() => vi.unstubAllGlobals());

  it.each([LEAD_ID, String(LEAD_ID)])('autentica el Lead %j y devuelve 403 con QA deshabilitado', async (leadId) => {
    const response = await post(JSON.stringify(body(leadId)));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ success: false, code: 'QA_LEAD_NOT_ALLOWED' });
  });

  it.each([LEAD_ID, String(LEAD_ID), Number.MAX_SAFE_INTEGER, String(Number.MAX_SAFE_INTEGER)])(
    'interpreta %j como el entero de la allowlist', async (leadId) => {
      env.set('KOMMO_CUMPLEANOS_QA_ENABLED', 'true');
      env.set('KOMMO_CUMPLEANOS_QA_LEADS', String(leadId));
      const token = signedToken({ ...CLAIMS, entity_id: Number(leadId) });
      const response = await post(JSON.stringify(body(leadId, token, 'https://test.invalid')));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ success: false, code: 'INVALID_RETURN_URL' });
    },
  );

  it('aplica la allowlist cuando QA está habilitado', async () => {
    env.set('KOMMO_CUMPLEANOS_QA_ENABLED', 'true');
    env.set('KOMMO_CUMPLEANOS_QA_LEADS', String(LEAD_ID + 1));
    const response = await post(JSON.stringify(body(String(LEAD_ID))));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ success: false, code: 'QA_LEAD_NOT_ALLOWED' });
  });

  it.each([
    ['firma', signedToken(CLAIMS, 'another-synthetic-secret')],
    ['cuenta', signedToken({ ...CLAIMS, account_id: CLAIMS.account_id + 1 })],
    ['subdominio', signedToken({ ...CLAIMS, subdomain: 'other' })],
    ['tipo de entidad', signedToken({ ...CLAIMS, entity_type: 'contacts' })],
    ['ID de entidad', signedToken({ ...CLAIMS, entity_id: LEAD_ID + 1 })],
    ['integración', signedToken({ ...CLAIMS, client_uid: 'other-widget' })],
  ])('devuelve 401 si el JWT no coincide en %s', async (_case, token) => {
    const response = await post(JSON.stringify(body(String(LEAD_ID), token)));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ success: false, code: 'UNAUTHORIZED' });
  });

  it.each([
    '', ' ', ' 65255419', '65255419\n', '065255419', '+65255419', '0', '-65255419',
    '65255419.0', '6.5255419e7', '0x3e3b6fb', '{{lead.id}}', '９',
    String(Number.MAX_SAFE_INTEGER + 1), 0, -LEAD_ID, LEAD_ID + 0.5,
    Number.MAX_SAFE_INTEGER + 1, null, true, [LEAD_ID], {},
  ])('devuelve 400 para lead_id malformado %j', async (leadId) => {
    const response = await post(JSON.stringify(body(leadId)));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ success: false, code: 'INVALID_PAYLOAD' });
  });

  it.each(['6.5255419e7', '65255419.0', '65255419.000000001'])('rechaza el literal numérico ambiguo %s', async (literal) => {
    const raw = JSON.stringify(body(LEAD_ID)).replace(`"lead_id":${LEAD_ID}`, `"lead_id":${literal}`);
    const response = await post(raw);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ success: false, code: 'INVALID_PAYLOAD' });
  });

  it.each([
    { ...body(LEAD_ID), extra: true },
    { ...body(LEAD_ID), data: { ...body(LEAD_ID).data, extra: true } },
    { ...body(LEAD_ID), data: { ...body(LEAD_ID).data, purpose: 'other' } },
    { ...body(LEAD_ID), token: 123 },
    { ...body(LEAD_ID), return_url: '' },
  ])('mantiene la validación estricta del resto del cuerpo %#', async (invalidBody) => {
    const response = await post(JSON.stringify(invalidBody));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ success: false, code: 'INVALID_PAYLOAD' });
  });
});
