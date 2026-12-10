import { describe, expect, it } from 'vitest';
import { formatSoles } from '@/lib/comercial/moneda';
describe('importes comerciales exactos',()=>{
  it('formatea sin convertir a número binario',()=>{expect(formatSoles('9007199254740993.01')).toBe('S/ 9,007,199,254,740,993.01');expect(formatSoles('0.10')).toBe('S/ 0.10');expect(formatSoles('1234')).toBe('S/ 1,234.00')});
  it('rechaza valores inciertos o con más de dos decimales',()=>{expect(formatSoles(null)).toBe('No disponible');expect(formatSoles('1.234')).toBe('No disponible');expect(formatSoles('NaN')).toBe('No disponible')});
});
