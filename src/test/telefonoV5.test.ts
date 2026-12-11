import { describe, expect, it } from 'vitest';
import { normalizarTelefonoV5 } from '@/lib/comercial/telefonoV5';

describe('V5 canonical phone identity matches private SQL policy', () => {
  it.each(['964611716', '51964611716', '051964611716', '+51964611716', '964 611 716', '+51 (964) 611-716', '051-964.611.716'])('recognizes historical Peru equivalence: %s', (v) => {
    expect(normalizarTelefonoV5(v)).toBe('+51964611716');
  });
  it.each([null, '', ' ', 'invalid964611716', '+999123456789', '96461171', '123456789', '+5112345678', '+5196461171', '+51+964611716', '++51964611716', '+51964611716 ext 1', '+51(964611716', '14155552671'])('rejects invalid, empty or ambiguous: %s', (v) => {
    expect(normalizarTelefonoV5(v)).toBeNull();
  });
  it.each(['+12015550123', '+447400123456', '+34612345678', '+5491123456789', '+5511961234567', '+56221234567', '+573211234567', '+522221234567', '+33612345678', '+4915123456789', '+819012345678', '+918123456789', '+61412345678'])('preserves explicit international identity: %s', (v) => {
    expect(normalizarTelefonoV5(v)).toBe(v);
  });
  it('keeps genuinely different numbers distinct', () => {
    expect(normalizarTelefonoV5('964611717')).toBe('+51964611717');
    expect(normalizarTelefonoV5('964611717')).not.toBe(normalizarTelefonoV5('964611716'));
  });
});
