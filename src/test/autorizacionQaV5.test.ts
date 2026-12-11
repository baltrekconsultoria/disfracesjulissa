import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTORIZACION_QA_HABILITADA, crearBajaAdministrativa, crearRegistroAutorizacionQA, crearRevocacionQA, validarAutorizacionQA, validarBajaAdministrativa } from '@/lib/comercial/autorizacionQa';

const ahora = new Date('2026-12-11T20:00:00Z');
const qa = { campana_id: '60000000-0000-0000-0000-000000000001', campana_revision: 3, kommo_contact_id: 76347399, telefono: '+51964611716', evidencia: 'AUTORIZACION BALTREK', otorgado_at: '2026-12-11T19:00:00Z', expira_at: '2026-12-11T21:00:00Z' };
const baja = { mensaje_id: 'CONVERSACION-A1-MENSAJE-1', telefono: '+51964611716', kommo_contact_id: 76347399, recibido_at: '2026-12-11T19:30:00Z', evidencia: 'RESPUESTA BAJA VERIFICADA EN CHAT' };

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(ahora); });
afterEach(() => { vi.useRealTimers(); });

describe('V5 autorización QA separada', () => {
  it('se habilita tras 0029 y conserva el bloqueo cuando el adaptador está apagado', async () => {
    const rpc = vi.fn(); expect(AUTORIZACION_QA_HABILITADA).toBe(true);
    await expect(crearRegistroAutorizacionQA(rpc, false)('cliente', qa)).rejects.toThrow('No se registró nada'); expect(rpc).not.toHaveBeenCalled();
  });
  it('valida identidad, evidencia y vigencia máxima de 48 horas', () => {
    expect(validarAutorizacionQA(qa, ahora)).toBeNull();
    expect(validarAutorizacionQA({ ...qa, campana_revision: 0 }, ahora)).toMatch(/versión/);
    expect(validarAutorizacionQA({ ...qa, telefono: '964611716' }, ahora)).toMatch(/formato internacional/);
    expect(validarAutorizacionQA({ ...qa, evidencia: '' }, ahora)).toMatch(/evidencia/);
    expect(validarAutorizacionQA({ ...qa, expira_at: '2026-12-13T20:00:00Z' }, ahora)).toMatch(/48 horas/);
  });
  it('rechaza otorgamiento futuro, vencimiento pasado y fechas sin zona', () => {
    expect(validarAutorizacionQA({ ...qa, otorgado_at: '2026-12-11T21:00:00Z', expira_at: '2026-12-11T22:00:00Z' }, ahora)).toMatch(/futuro/);
    expect(validarAutorizacionQA({ ...qa, expira_at: '2026-12-11T19:00:00Z' }, ahora)).toMatch(/vencimiento/i);
    expect(validarAutorizacionQA({ ...qa, expira_at: '2026-12-11T21:00:00' }, ahora)).toMatch(/zona horaria/);
  });
  it('envía campaña, versión, contacto, teléfono y evidencia a la RPC separada', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'q1', estado: 'vigente' }, error: null });
    await crearRegistroAutorizacionQA(rpc, true)('cliente', qa);
    expect(rpc).toHaveBeenCalledWith('registrar_autorizacion_qa_v5', expect.objectContaining({ p_cliente: 'cliente', p_campana: qa.campana_id, p_revision: 3, p_contacto: qa.kommo_contact_id, p_telefono: qa.telefono }));
    expect(rpc.mock.calls[0][0]).not.toBe('registrar_consentimiento_v5');
  });
  it('revocación exige evidencia y usa la autorización QA', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 'q1', estado: 'revocada' }, error: null });
    await expect(crearRevocacionQA(rpc, true)('q1', '')).rejects.toThrow(/motivo/); expect(rpc).not.toHaveBeenCalled();
    await crearRevocacionQA(rpc, true)('q1', 'CIERRE DE PRUEBA');
    expect(rpc).toHaveBeenCalledWith('revocar_autorizacion_qa_v5', { p_id: 'q1', p_evidencia: 'CIERRE DE PRUEBA' });
  });
  it('propaga errores sin afirmar que la autorización existe', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'QA_BAJA_VIGENTE' } });
    await expect(crearRegistroAutorizacionQA(rpc, true)('cliente', qa)).rejects.toThrow('QA_BAJA_VIGENTE');
  });
  it('explica el rechazo de identidad sin reintentar ni alterar contacto o teléfono', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'QA_IDENTIDAD' } });
    await expect(crearRegistroAutorizacionQA(rpc, true)('41872a92-8369-403a-9fee-2b21cfae66b6', qa)).rejects.toThrow(/No se registró la autorización QA:.*formatos equivalentes/);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('registrar_autorizacion_qa_v5', expect.objectContaining({ p_cliente: '41872a92-8369-403a-9fee-2b21cfae66b6', p_contacto: 76347399, p_telefono: '+51964611716' }));
  });
  it('acepta las fechas con zona del incidente: 32 horas y 9 minutos, no más de 48', () => {
    expect(validarAutorizacionQA({ ...qa, otorgado_at: '2026-12-11T15:50:00-05:00', expira_at: '2026-12-12T23:59:00-05:00' }, new Date('2026-12-11T20:57:00Z'))).toBeNull();
  });
});

describe('V5 BAJA administrativa', () => {
  it('exige referencia, evidencia, teléfono y fecha verificable', () => {
    expect(validarBajaAdministrativa(baja, ahora)).toBeNull();
    expect(validarBajaAdministrativa({ ...baja, mensaje_id: '' }, ahora)).toMatch(/referencia/);
    expect(validarBajaAdministrativa({ ...baja, evidencia: '' }, ahora)).toMatch(/evidencia/);
    expect(validarBajaAdministrativa({ ...baja, recibido_at: '2026-12-12T19:30:00Z' }, ahora)).toMatch(/futura/);
  });
  it('registra una BAJA para todo el número, no un consentimiento', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ resultado: 'revocado', revocados: 2, qa_revocadas: 1 }], error: null });
    const r = await crearBajaAdministrativa(rpc, true)(baja);
    expect(r).toEqual({ resultado: 'revocado', revocados: 2, qa_revocadas: 1 });
    expect(rpc).toHaveBeenCalledWith('registrar_baja_administrativa_v5', expect.objectContaining({ p_telefono: baja.telefono, p_evidencia: baja.evidencia }));
  });
  it('BAJA también queda bloqueada antes de la migración', async () => {
    const rpc = vi.fn(); await expect(crearBajaAdministrativa(rpc, false)(baja)).rejects.toThrow('No se registró nada'); expect(rpc).not.toHaveBeenCalled();
  });
});
