import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { verifyKommoSalesbotJwt } from '../../supabase/functions/_shared/kommo-salesbot-jwt';

const enc = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
function signed(payload: unknown, secret = 'widget-secret') {
  const head = enc({ alg: 'HS256', typ: 'JWT' }); const body = enc(payload);
  return `${head}.${body}.${createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')}`;
}
const expected = { account_id: 9, subdomain: 'julissa', entity_type: 'leads', entity_id: 123, client_uid: 'widget-1' } as const;

describe('JWT de widget Salesbot', () => {
  it('acepta sólo el JWT firmado para el Lead exacto', async () => {
    expect(await verifyKommoSalesbotJwt(signed(expected), 'widget-secret', expected)).toMatchObject(expected);
  });
  it.each([
    signed({ ...expected, entity_id: 124 }),
    signed(expected, 'other-secret'),
  ])('rechaza suplantación o firma ajena', async (token) => {
    expect(await verifyKommoSalesbotJwt(token, 'widget-secret', expected)).toBeNull();
  });
});
