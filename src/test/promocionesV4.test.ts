import { describe, it, expect } from 'vitest';
import { evaluarPromocion, calcularDescuento, elegirBeneficio, type Promocion, type ContextoCliente } from '@/lib/comercial/promociones';

const cumple: Promocion = { id: 'p1', nombre: 'CUMPLE', tipo: 'cumpleanos', descuento_tipo: 'porcentaje', descuento_valor: 10, segmentos: [], vigencia_inicio: null, vigencia_fin: null, limite_por_cliente: 1, periodo_limite: 'anio', activo: true, version: 1 };
const ctx = (o: Partial<ContextoCliente> = {}): ContextoCliente => ({ cumpleanos: { dia: 15, mes: 3 }, categoria: 'regular', usos: [], ...o });
const d = (s: string) => new Date(s);

describe('Comercial V4 — elegibilidad', () => {
  it('cumpleaños dentro del mes es elegible', () => expect(evaluarPromocion(cumple, ctx(), d('2027-03-02T15:00:00Z')).elegible).toBe(true));
  it('cumpleaños fuera del mes no es elegible', () => expect(evaluarPromocion(cumple, ctx(), d('2027-04-02T15:00:00Z')).motivo).toBe('fuera_del_mes'));
  it('usa hora de Lima: 01/04 03:00 UTC sigue siendo marzo en Lima', () => expect(evaluarPromocion(cumple, ctx(), d('2027-04-01T03:00:00Z')).elegible).toBe(true));
  it('29/02 es elegible en febrero de un año no bisiesto', () => expect(evaluarPromocion(cumple, ctx({ cumpleanos: { dia: 29, mes: 2 } }), d('2027-02-10T15:00:00Z')).elegible).toBe(true));
  it('sin cumpleaños confirmado (candidata pendiente) no es elegible', () => expect(evaluarPromocion(cumple, ctx({ cumpleanos: null }), d('2027-03-02T15:00:00Z')).motivo).toBe('sin_cumpleanos_confirmado'));
  it('una utilización por año calendario', () => {
    const usos = [{ promocion_id: 'p1', periodo: '2027', estado: 'aplicado' as const }];
    expect(evaluarPromocion(cumple, ctx({ usos }), d('2027-03-20T15:00:00Z')).motivo).toBe('limite_utilizado');
    expect(evaluarPromocion(cumple, ctx({ usos }), d('2028-03-20T15:00:00Z')).elegible).toBe(true);
  });
  it('un uso anulado se retiene; solo uno restituido libera', () => {
    expect(evaluarPromocion(cumple, ctx({ usos: [{ promocion_id: 'p1', periodo: '2027', estado: 'anulado_retenido' }] }), d('2027-03-20T15:00:00Z')).elegible).toBe(false);
    expect(evaluarPromocion(cumple, ctx({ usos: [{ promocion_id: 'p1', periodo: '2027', estado: 'restituido' }] }), d('2027-03-20T15:00:00Z')).elegible).toBe(true);
  });
  it('inactiva o vencida no es elegible', () => {
    expect(evaluarPromocion({ ...cumple, activo: false }, ctx(), d('2027-03-02T15:00:00Z')).motivo).toBe('inactiva');
    expect(evaluarPromocion({ ...cumple, vigencia_fin: '2027-02-28' }, ctx(), d('2027-03-02T15:00:00Z')).motivo).toBe('fuera_de_vigencia');
  });
  it('pendiente de revisión o excluido no recibe beneficios segmentados', () => {
    expect(evaluarPromocion(cumple, ctx({ categoria: 'pendiente_revision' }), d('2027-03-02T15:00:00Z')).motivo).toBe('clasificacion_no_elegible');
    const vip: Promocion = { ...cumple, id: 'p2', tipo: 'clasificacion', segmentos: ['vip'] };
    expect(evaluarPromocion(vip, ctx({ categoria: 'excluido' }), d('2027-03-02T15:00:00Z')).motivo).toBe('clasificacion_no_elegible');
    expect(evaluarPromocion(vip, ctx({ categoria: 'vip' }), d('2027-03-02T15:00:00Z')).elegible).toBe(true);
    expect(evaluarPromocion(vip, ctx({ categoria: 'regular' }), d('2027-03-02T15:00:00Z')).motivo).toBe('segmento_no_elegible');
  });
});

describe('Comercial V4 — cálculo', () => {
  it('10% con redondeo a céntimos', () => expect(calcularDescuento(cumple, 33.33)).toEqual({ original: 33.33, descuento: 3.33, total: 30 }));
  it('monto fijo nunca supera el importe', () => expect(calcularDescuento({ descuento_tipo: 'monto', descuento_valor: 50 }, 40)).toEqual({ original: 40, descuento: 40, total: 0 }));
  it('contrato multidisfraz: se descuenta sobre la suma del alquiler', () => expect(calcularDescuento(cumple, 80 + 120).total).toBe(180));
  it('no acumula: elige una sola, la de mayor descuento o la seleccionada', () => {
    const fijo: Promocion = { ...cumple, id: 'p3', tipo: 'general', descuento_tipo: 'monto', descuento_valor: 30 };
    const evals = [evaluarPromocion(cumple, ctx(), d('2027-03-02T15:00:00Z')), evaluarPromocion(fijo, ctx(), d('2027-03-02T15:00:00Z'))];
    expect(elegirBeneficio(evals, 200)!.descuento).toBe(30);
    expect(elegirBeneficio(evals, 200, 'p1')!.descuento).toBe(20);
  });
});
