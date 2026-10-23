import { describe, it, expect, vi } from 'vitest';
import { pilotDiagnostic, inboundDiagnosticResponse } from '../../supabase/functions/kommo-process-inbound/diagnostic';

const AHORA = new Date('2026-10-23T18:00:00Z');
const reg = (over: Record<string, unknown> = {}) => JSON.stringify({
  habilitado: true,
  lead_id: '64623249',
  evento_id: '5258b262-badc-46e5-adeb-556d942de840',
  alta_automatica: false,
  expira_at: '2099-01-01T00:00:00Z',
  consumida_at: null,
  ...over,
});

describe('2F-5F.6F · diagnóstico administrativo lee el control de PostgreSQL', () => {
  it('apagado conserva el consumo persistido del piloto', () => {
    expect(pilotDiagnostic(reg({ habilitado: false, consumida_at: '2026-10-23T19:22:34.761Z' }), AHORA)).toMatchObject({ modo: 'apagado', consumida: true, procesamiento_piloto_permitido: false });
  });
  it('apagado impide procesamiento piloto y alta incluso con alta encendida', () => {
    expect(pilotDiagnostic(reg({ habilitado: false, alta_automatica: true }), AHORA)).toMatchObject({
      modo: 'apagado', autorizacion: 'apagada', procesamiento_piloto_permitido: false,
      alta_para_lead_supervisado_permitida: false, consumida: false,
    });
  });
  it('piloto vigente permite exclusivamente el Lead y evento supervisados', () => {
    expect(pilotDiagnostic(reg(), AHORA)).toMatchObject({
      modo: 'piloto', autorizacion: 'vigente', lead_supervisado_coincide: true,
      evento_supervisado_coincide: true, procesamiento_piloto_permitido: true,
    });
  });
  it('otro Lead válido no autoriza al supervisado', () => {
    expect(pilotDiagnostic(reg({ lead_id: '64623250', alta_automatica: true }), AHORA)).toMatchObject({
      lead_supervisado_coincide: false, procesamiento_piloto_permitido: false,
      alta_para_lead_supervisado_permitida: false,
    });
  });
  it('alta apagada no autoriza creación', () => {
    expect(pilotDiagnostic(reg(), AHORA)).toMatchObject({ alta_para_lead_supervisado_permitida: false });
  });
  it('alta encendida solo autoriza creación bajo autorización vigente exacta', () => {
    expect(pilotDiagnostic(reg({ alta_automatica: true }), AHORA)).toMatchObject({
      procesamiento_piloto_permitido: true, alta_para_lead_supervisado_permitida: true,
    });
  });
  it('configuración inválida, vencida, ausente o consumida se reporta cerrada', () => {
    expect(pilotDiagnostic('no-json', AHORA)).toMatchObject({ modo: 'apagado', autorizacion: 'invalida' });
    expect(pilotDiagnostic(reg({ expira_at: '2020-01-01T00:00:00Z' }), AHORA)).toMatchObject({ modo: 'apagado', autorizacion: 'vencida' });
    expect(pilotDiagnostic(null, AHORA)).toMatchObject({ modo: 'apagado', autorizacion: 'ausente' });
    expect(pilotDiagnostic(reg({ consumida_at: '2026-10-23T18:30:00Z' }), AHORA)).toMatchObject({ modo: 'apagado', autorizacion: 'consumida', consumida: true });
  });
  it.each(['visitante', 'operador no administrador'])('%s rechazado antes de leer el control', async () => {
    const loadControl = vi.fn();
    const response = await inboundDiagnosticResponse(new Request('https://example.test/?diagnostic=1'), {}, {}, async () => false, loadControl);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'No autorizado.' });
    expect(loadControl).not.toHaveBeenCalled();
  });
  it('administrador obtiene solo estados, sin escrituras ni peticiones externas', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const loadControl = vi.fn(async () => ({ raw: reg() }));
    const response = await inboundDiagnosticResponse(new Request('https://example.test/?diagnostic=1'), { release: 'test' }, {}, async () => true, loadControl);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.diagnostic).toBe(true);
    expect(body.build).toEqual({ release: 'test' });
    expect(body.piloto).toMatchObject({ modo: 'piloto', autorizacion: 'vigente' });
    expect(JSON.stringify(body)).not.toContain('64623249');
    expect(JSON.stringify(body)).not.toContain('5258b262');
    expect(loadControl).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
  it('error de lectura de PostgreSQL → diagnóstico cerrado', async () => {
    const response = await inboundDiagnosticResponse(new Request('https://example.test/?diagnostic=1'), {}, {}, async () => true, async () => ({ error: 'down' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      piloto: { modo: 'apagado', autorizacion: 'error_lectura', procesamiento_piloto_permitido: false, alta_para_lead_supervisado_permitida: false },
    });
  });
});
