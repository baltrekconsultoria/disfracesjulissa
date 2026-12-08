import { describe, expect, it } from 'vitest';
import { calcularDescuento, reservar, consumir, cancelar, combinar, cumpleanosElegible } from '@/lib/comercial/promociones';
const promo={tipo:'porcentaje' as const,valor:10,desde:'2026-02-01',hasta:'2026-02-28',acumulable:false};
describe('simulación de promociones con reglas sintéticas',()=>{
 it('10% durante mes de cumpleaños, únicamente escenario QA',()=>{expect(calcularDescuento(10000,promo,'2026-02-01')).toBe(1000);expect(calcularDescuento(10000,promo,'2026-03-01')).toBe(0)});
 it('cumpleaños mes y una vez por año usando historial simulado',()=>{expect(cumpleanosElegible(2,'2026-02-15',[])).toBe(true);expect(cumpleanosElegible(2,'2026-02-15',[2026])).toBe(false);expect(cumpleanosElegible(2,'2026-03-01',[])).toBe(false);expect(cumpleanosElegible(2,'2027-02-10',[2026])).toBe(true)});
 it('redondea, limita y valida valores',()=>{expect(calcularDescuento(5,promo,'2026-02-01')).toBe(1);expect(calcularDescuento(100,{...promo,tipo:'fijo',valor:200},'2026-02-02')).toBe(100);expect(()=>calcularDescuento(1.1,promo,'2026-02-01')).toThrow();expect(()=>calcularDescuento(100,promo,'2026-02-30')).toThrow()});
 it('reserva y consumo idempotentes, bloquea otra solicitud y cancelación consumida',()=>{let r=reservar({estado:'disponible'},'qa-id','qa-contrato');expect(reservar(r,'qa-id','qa-contrato')).toEqual(r);expect(()=>reservar(r,'otra','qa-contrato')).toThrow();let c=consumir(r,'qa-id','qa-contrato');expect(consumir(c,'qa-id','qa-contrato')).toEqual(c);expect(()=>cancelar(c,'qa-id','qa-contrato')).toThrow()});
 it('cancelación de reserva y acumulación',()=>{let r=reservar({estado:'disponible'},'qa-id','qa-contrato');expect(cancelar(r,'qa-id','qa-contrato').estado).toBe('cancelado');expect(()=>combinar([10,20],[true,false])).toThrow();expect(combinar([10,20],[true,true])).toBe(30)});
});
