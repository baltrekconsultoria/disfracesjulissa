import { afterEach, describe, expect, it, vi } from 'vitest';
import { leadPerteneceAContacto, mainContactDecision, updateContactFields } from '../../supabase/functions/_shared/kommo';

const cfg = { token: 'mock', subdomain: 'mock' };
afterEach(() => vi.unstubAllGlobals());

describe('integración simulada de cumpleaños Kommo', () => {
  it('actualiza sólo el Contacto validado y conserva DD/MM', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    await updateContactFields(cfg as any, 7, [{ field_id: 99, value: '29/02' }]);
    expect(fetch.mock.calls[0][0]).toContain('/api/v4/contacts/7');
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ custom_fields_values: [{ field_id: 99, values: [{ value: '29/02' }] }] });
  });

  it('rechaza una suplantación: contacto adjunto pero no principal', () => {
    const lead = { _embedded: { contacts: [{ id: 7, is_main: true }, { id: 8 }] } };
    expect(leadPerteneceAContacto(lead, 8)).toBe(true);
    expect(mainContactDecision(lead).contactId).not.toBe(8);
  });
});
