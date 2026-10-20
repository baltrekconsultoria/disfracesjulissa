import { describe, it, expect } from 'vitest';
import { BUILD_INFO, isDiagnostic, diagnosticResponse } from '../../supabase/functions/_shared/build-info';

describe('sello de release y diagnóstico', () => {
  it('el release está sellado, nunca unstamped/latest/current', () => {
    for (const v of Object.values(BUILD_INFO)) expect(v).not.toMatch(/unstamped|latest|current/);
    expect(BUILD_INFO.release).toContain(BUILD_INFO.commit);
  });
  it('solo GET ?diagnostic=1 activa el diagnóstico', () => {
    expect(isDiagnostic(new Request('https://x/f?diagnostic=1'))).toBe(true);
    expect(isDiagnostic(new Request('https://x/f?diagnostic=1', { method: 'POST' }))).toBe(false);
    expect(isDiagnostic(new Request('https://x/f'))).toBe(false);
  });
  it('no admin → 403 sin build; admin → solo build', async () => {
    const r1 = await diagnosticResponse(new Request('https://x'), { ...BUILD_INFO }, {}, async () => false);
    expect(r1.status).toBe(403);
    const r2 = await diagnosticResponse(new Request('https://x'), { ...BUILD_INFO }, {}, async () => true);
    expect(await r2.json()).toEqual({ diagnostic: true, build: { ...BUILD_INFO } });
  });
});
