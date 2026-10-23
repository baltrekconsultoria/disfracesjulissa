import { describe, it, expect, vi } from 'vitest';
import { pilotDiagnostic, inboundDiagnosticResponse } from '../../supabase/functions/kommo-process-inbound/diagnostic';

describe('2F-5F.6A · diagnóstico administrativo sin efectos', () => {
  it('apagado impide procesamiento piloto y alta incluso con alta encendida', () => {
    expect(pilotDiagnostic('false', '64623249', 'true')).toMatchObject({ modo: 'apagado', aislamiento_activo: false, lead_supervisado_coincide: true, procesamiento_piloto_permitido: false, alta_para_lead_supervisado_permitida: false });
  });
  it('piloto activo permite exclusivamente el Lead supervisado correcto', () => {
    expect(pilotDiagnostic('true', '64623249', 'false')).toMatchObject({ modo: 'piloto', aislamiento_activo: true, procesamiento_piloto_permitido: true });
  });
  it('otro Lead válido no autoriza al supervisado', () => {
    expect(pilotDiagnostic('true', '64623250', 'true')).toMatchObject({ lead_supervisado_coincide: false, procesamiento_piloto_permitido: false, alta_para_lead_supervisado_permitida: false });
  });
  it('alta apagada no autoriza creación', () => {
    expect(pilotDiagnostic('true', '64623249', 'false')).toMatchObject({ alta_automatica_habilitada: false, alta_para_lead_supervisado_permitida: false });
  });
  it('alta encendida solo autoriza creación bajo aislamiento válido', () => {
    expect(pilotDiagnostic('on', '64623249', 'on')).toMatchObject({ alta_automatica_habilitada: true, alta_para_lead_supervisado_permitida: true });
  });
  it('configuración inválida se bloquea', () => {
    expect(pilotDiagnostic('true', 'invalid', 'true')).toMatchObject({ modo: 'bloqueado', aislamiento_activo: false, procesamiento_piloto_permitido: false, alta_para_lead_supervisado_permitida: false });
  });
  it.each(['visitante', 'operador no administrador'])('%s rechazado antes de leer configuración', async () => {
    const readEnv = vi.fn();
    const response = await inboundDiagnosticResponse(new Request('https://example.test/?diagnostic=1'), {}, {}, async () => false, readEnv);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'No autorizado.' });
    expect(readEnv).not.toHaveBeenCalled();
  });
  it('administrador obtiene solo estados sin escrituras ni peticiones externas', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const env: Record<string, string> = { KOMMO_INBOUND_PILOTO_ACTIVO: 'false', KOMMO_INBOUND_PILOTO_LEAD_ID: '64623249', KOMMO_INBOUND_ALTA_AUTOMATICA: 'false' };
    const readEnv = vi.fn((name: string) => env[name]);
    const response = await inboundDiagnosticResponse(new Request('https://example.test/?diagnostic=1'), { release: 'test' }, {}, async () => true, readEnv);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ diagnostic: true, build: { release: 'test' }, piloto: { modo: 'apagado', aislamiento_activo: false, lead_supervisado_coincide: true, alta_automatica_habilitada: false, procesamiento_piloto_permitido: false, alta_para_lead_supervisado_permitida: false } });
    expect(readEnv.mock.calls.map(([name]) => name)).toEqual(Object.keys(env));
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});