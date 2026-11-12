import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseFechaCumpleanos } from '../../supabase/functions/_shared/cumpleanos';
import { validatedKommoSalesbotReturnUrl } from '../../supabase/functions/_shared/kommo-salesbot-return';

describe('frontera rápida de cumpleaños', () => {
  it.each(['29/02', '31/01'])('accepts valid DD/MM %s', value => expect(parseFechaCumpleanos(value)).not.toBeNull());
  it.each(['29/02/2000', '31/04', '00/01', '1/2'])('rejects invalid DD/MM %s', value => expect(parseFechaCumpleanos(value)).toBeNull());
  it('rejects a return capability outside the exact Kommo route', () => {
    expect(validatedKommoSalesbotReturnUrl('https://evil.example/api/v4/salesbot/1/continue/2', 'julissa')).toBeNull();
    expect(validatedKommoSalesbotReturnUrl('https://julissa.kommo.com/api/v4/salesbot/1/continue/2?x=1', 'julissa')).toBeNull();
  });
  it('keeps the receiver queue-only and disabled pending a verified event key', () => {
    const source = readFileSync('supabase/functions/kommo-cumpleanos-respuesta/index.ts', 'utf8');
    expect(source).not.toContain('updateContactFields');
    expect(source).not.toContain('getLeadWithContacts');
    expect(source).toContain('CAPTURE_PROTOCOL_NOT_CONFIGURED');
  });
});
