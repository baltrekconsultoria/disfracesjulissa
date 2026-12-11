import { describe, expect, it, vi } from 'vitest';
import { crearRegistroConsentimiento, validarConsentimiento } from '@/lib/comercial/consentimientoPromocional';
const c = { estado:'otorgado' as const,telefono:'+51911111111',origen:'FORMULARIO',evidencia:'EVIDENCIA',texto_version:'V1',ocurrido_at:'2026-12-10T10:00:00-05:00' };
describe('Consentimiento V5', () => {
 it('bloquea registro sin almacenamiento autorizado', async () => { const rpc=vi.fn(); await expect(crearRegistroConsentimiento(rpc,false)('cliente',null,c)).rejects.toThrow('No se ha registrado nada'); expect(rpc).not.toHaveBeenCalled(); });
 it('exige evidencia, no basta un cumpleaños o contrato', () => expect(validarConsentimiento({ ...c,evidencia:'' })).toBeTruthy());
 it('rechaza un teléfono peruano incompleto', () => expect(validarConsentimiento({ ...c,telefono:'+51911' })).toBeTruthy());
 it('exige zona horaria explícita', () => expect(validarConsentimiento({ ...c,ocurrido_at:'2026-12-10T10:00:00' })).toBeTruthy());
 it('rechaza fecha futura', () => expect(validarConsentimiento({ ...c,ocurrido_at:'2099-01-01T10:00:00-05:00' })).toBeTruthy());
 it('registra revocación con revisión esperada', async () => { const rpc=vi.fn().mockResolvedValue({ data:{ estado:'revocado',revision:2 },error:null }); expect(await crearRegistroConsentimiento(rpc,true)('cliente',1,{ ...c,estado:'revocado' })).toMatchObject({ estado:'revocado',revision:2 }); expect(rpc).toHaveBeenCalledWith('registrar_consentimiento_v5',expect.objectContaining({ p_cliente:'cliente',p_revision:1,p_estado:'revocado' })); });
 it('propaga conflicto, nunca declara consentimiento registrado', async () => { const rpc=vi.fn().mockResolvedValue({ data:null,error:{ message:'CONSENTIMIENTO_CAMBIO' } }); await expect(crearRegistroConsentimiento(rpc,true)('cliente',1,c)).rejects.toThrow('CONSENTIMIENTO_CAMBIO'); });
});
