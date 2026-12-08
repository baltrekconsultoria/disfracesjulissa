import { describe, expect, it } from 'vitest';
import { clasificar } from '@/lib/comercial/segmentos';
const r={minimoFrecuente:2,minimoVip:4,diasInactivo:90}; // QA only
const m=(contratos:number,diasDesdeUltima:number|null)=>({contratos,diasDesdeUltima,totalContractual:null});
describe('clasificación con reglas proporcionadas',()=>{
 it('sin operaciones',()=>expect(clasificar(m(0,null),r)).toBe('nuevo'));
 it('límites y cambios',()=>{expect(clasificar(m(1,89),r)).toBe('sin_clasificar');expect(clasificar(m(2,89),r)).toBe('frecuente');expect(clasificar(m(4,89),r)).toBe('vip');expect(clasificar(m(4,90),r)).toBe('inactivo')});
 it('es reproducible y rechaza reglas inválidas',()=>{expect(clasificar(m(2,2),r)).toBe(clasificar(m(2,2),r));expect(()=>clasificar(m(2,2),{...r,minimoVip:1})).toThrow()});
});
