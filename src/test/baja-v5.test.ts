import { describe, expect, it, vi } from 'vitest';
import { crearBajaAdministrativa, validarBajaAdministrativa } from '@/lib/comercial/autorizacionQa';

describe('BAJA verificada de un número sintético', () => {
  const baja = { mensaje_id: 'QA-EVENTO-1', telefono: '900 000 001', kommo_contact_id: null, recibido_at: '2026-01-01T10:00:00-05:00', evidencia: 'QA EVIDENCIA SINTETICA' };
  it('normaliza el número antes de registrar la BAJA sin crear consentimiento', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ resultado: 'sin_consentimiento', revocados: 0, qa_revocadas: 0 }], error: null });
    expect(validarBajaAdministrativa(baja, new Date('2026-01-02T00:00:00Z'))).toBeNull();
    await crearBajaAdministrativa(rpc, true)(baja);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('registrar_baja_administrativa_v5', expect.objectContaining({ p_mensaje_id: 'QA-EVENTO-1', p_telefono: '+51900000001' }));
  });
  it('no registra teléfonos inválidos ni fechas futuras', async () => {
    const rpc = vi.fn();
    await expect(crearBajaAdministrativa(rpc, true)({ ...baja, telefono: '123' })).rejects.toThrow(/teléfono/i);
    expect(validarBajaAdministrativa({ ...baja, recibido_at: '2099-01-01T10:00:00Z' })).toMatch(/futura/);
    expect(rpc).not.toHaveBeenCalled();
  });
});
