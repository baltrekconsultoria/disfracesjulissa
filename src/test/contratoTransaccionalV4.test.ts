import { describe, it, expect } from 'vitest';
import { montosContrato, mensajeRechazoPromocion, CREACION_TRANSACCIONAL_HABILITADA } from '@/lib/comercial/contratoTransaccional';
import { saldo, estadoPago } from '@/lib/pagos';

describe('Comercial V4 — importes persistidos', () => {
  it('contrato sin promoción imprime solo el total', () => expect(montosContrato(150, null, null)).toEqual({ total: 150, conDescuento: false }));
  it('con promoción imprime original, descuento y total guardados', () => expect(montosContrato(120, 133.33, 13.33)).toEqual({ total: 120, conDescuento: true, original: 133.33, descuento: 13.33 }));
  it('el saldo y los pagos parciales se calculan sobre el neto; anular un pago lo devuelve al saldo', () => {
    const pagos = [{ monto: 50 }, { monto: 30, anulado_at: '2027-01-01' }];
    expect(saldo(120, pagos)).toBe(70);
    expect(estadoPago(120, pagos)).toBe('PARCIAL');
  });
  it('rechazo por cambio de promoción pide revisar, nunca cambia el importe en silencio', () => {
    expect(mensajeRechazoPromocion({ message: 'PROMOCION_CAMBIO', details: 'version' })).toMatch(/Revisa los importes/);
    expect(mensajeRechazoPromocion({ message: 'PROMOCION_NO_ELEGIBLE', details: 'limite_utilizado' })).toMatch(/ya utilizó/);
    expect(mensajeRechazoPromocion({ message: 'Disfraz no disponible' })).toBeNull();
  });
  it('la creación transaccional sigue apagada hasta su autorización', () => expect(CREACION_TRANSACCIONAL_HABILITADA).toBe(false));
});
