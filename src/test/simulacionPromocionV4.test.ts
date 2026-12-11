import { describe, it, expect } from 'vitest';
import { simularMontos } from '@/lib/comercial/simulacionPromocion';

describe('simulación de promoción en el asistente', () => {
  it('CUMPLEAÑOS 10% sobre S/ 70 simula S/ 63', () => {
    expect(simularMontos(70, 0, { elegible: true, descuento: 7 }).total).toBe(63);
  });
  it('sin promoción simula S/ 70', () => {
    expect(simularMontos(70, 0, null).total).toBe(70);
  });
  it('el saldo simulado descuenta el adelanto', () => {
    expect(simularMontos(70, 20, { elegible: true, descuento: 7 }).saldo).toBe(43);
    expect(simularMontos(70, 20, null).saldo).toBe(50);
  });
  it('una promoción no elegible no descuenta', () => {
    expect(simularMontos(70, 0, { elegible: false, descuento: 7 }).total).toBe(70);
  });
});
