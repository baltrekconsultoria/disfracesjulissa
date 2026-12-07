import { describe, expect, it, vi } from 'vitest';
import { continueKommoSalesbot, validatedKommoSalesbotReturnUrl } from '../../supabase/functions/_shared/kommo-salesbot-return';

describe('return_url de Salesbot', () => {
  const good = 'https://julissa.kommo.com/api/v4/salesbot/321/continue/123';
  it('acepta exclusivamente la capability URL oficial de la cuenta', () => {
    expect(validatedKommoSalesbotReturnUrl(good, 'julissa')).toBe(good);
    expect(validatedKommoSalesbotReturnUrl('https://evil.example/api/v4/salesbot/321/continue/123', 'julissa')).toBeNull();
    expect(validatedKommoSalesbotReturnUrl('https://julissa.kommo.com/api/v4/salesbot/321/continue/123?next=x', 'julissa')).toBeNull();
  });
  it('continúa con el payload protocolario mínimo', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 202 })); vi.stubGlobal('fetch', fetch);
    await expect(continueKommoSalesbot(good)).resolves.toBe('continued');
    expect(JSON.parse(String(fetch.mock.calls[0][1].body))).toEqual({ data: { status: 'accepted' } });
  });
  it('does not classify an uncertain server response as safe to retry', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })));
    await expect(continueKommoSalesbot(good)).resolves.toBe('unknown');
  });
});
