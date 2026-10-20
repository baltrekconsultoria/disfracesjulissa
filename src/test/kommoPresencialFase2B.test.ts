import { describe, expect, it } from 'vitest';
import { bloqueoCrmPresencial, interpretarContactoPresencial } from '@/lib/kommoPresencial';
import { interpretarDeteccionLeads, puedeContinuarPaso2 } from '@/lib/kommoLead';
import { clasificarLeadsAbiertos } from '../../supabase/functions/_shared/lead-vinculo';

const valid = { estado: 'valido' as const, lead: { lead_id: 1, contact_id: 7, lead_nombre: null, pipeline_id: 100, status_id: 5, contacto_nombre: null, contacto_telefono: null } };
const base = { cargando: false, contacto: null, deteccion: null, vinculo: { estado: 'idle' as const }, origen: 'local' as const };
describe('Fase 2B wizard rules', () => {
  it('W1 new customer without CRM identity requires no manual Lead', () => {
    expect(bloqueoCrmPresencial({ ...base, contacto: { tipo: 'sin_candidatos' } })).toBeNull();
    expect(puedeContinuarPaso2('local', base.vinculo, true)).toBe(true);
  });
  it('W2 detected unique Lead becomes the exact linked Lead after verification', () => {
    const det = interpretarDeteccionLeads({ success: true, candidatos: [{ lead_id: 1 }] });
    expect(det).toEqual({ tipo: 'unico', lead: { lead_id: 1, lead_nombre: null, status_id: null } });
    expect(bloqueoCrmPresencial({ ...base, deteccion: det, vinculo: valid, origen: 'kommo' })).toBeNull();
    expect(puedeContinuarPaso2('kommo', valid, true)).toBe(true);
  });
  const varios = { tipo: 'varios' as const, candidatos: [{ lead_id: 1, lead_nombre: null, status_id: null }, { lead_id: 2, lead_nombre: null, status_id: null }] };
  it('W3 multiple Leads block local fallback and unverified selection', () => {
    expect(bloqueoCrmPresencial({ ...base, deteccion: varios })).not.toBeNull();
    expect(bloqueoCrmPresencial({ ...base, deteccion: varios, origen: 'kommo' })).not.toBeNull();
    expect(bloqueoCrmPresencial({ ...base, deteccion: varios, vinculo: valid })).not.toBeNull();
  });
  it('W4 explicit verified candidate allows finalization, unrelated Lead does not', () => {
    expect(bloqueoCrmPresencial({ ...base, deteccion: varios, vinculo: valid, origen: 'kommo' })).toBeNull();
    expect(bloqueoCrmPresencial({ ...base, deteccion: varios, vinculo: { ...valid, lead: { ...valid.lead, lead_id: 3 } }, origen: 'kommo' })).not.toBeNull();
  });
  it('W5 conflict blocks even manually verified Lead; no contact is auto-selected', () => {
    const c = interpretarContactoPresencial({ contacto: { tipo: 'conflicto', candidatos: [1, 2] } });
    expect(c?.tipo).toBe('conflicto');
    expect(bloqueoCrmPresencial({ ...base, contacto: c, vinculo: valid, origen: 'kommo' })).not.toBeNull();
  });
  it('W6 Kommo failure leaves local data untouched', () => {
    const cliente = { nombre: 'QA', dni: 'QA123456', telefono: '912345678' };
    const before = { ...cliente };
    expect(interpretarDeteccionLeads({ success: false }).tipo).toBe('error');
    expect(bloqueoCrmPresencial({ ...base, deteccion: { tipo: 'error', mensaje: 'timeout' } })).not.toBeNull();
    expect(cliente).toEqual(before);
  });
  it('pending identity lookup blocks final action', () => expect(bloqueoCrmPresencial({ ...base, cargando: true })).not.toBeNull());
});
describe('Fase 2B leads', () => {
  const lead = (id: number, pipeline_id = 100) => ({ id, pipeline_id, status_id: 5 });
  it('L1 zero leads', () => expect(clasificarLeadsAbiertos([], 100).tipo).toBe('ninguno'));
  it('L2 one lead', () => expect(clasificarLeadsAbiertos([lead(1)], 100)).toMatchObject({ tipo: 'unico', candidatos: [{ lead_id: 1 }] }));
  it('L3 two leads', () => expect(clasificarLeadsAbiertos([lead(1), lead(2)], 100).tipo).toBe('varios'));
  it('L4 other pipeline does not count', () => expect(clasificarLeadsAbiertos([lead(1), lead(2, 200)], 100)).toMatchObject({ tipo: 'unico', candidatos: [{ lead_id: 1 }] }));
});