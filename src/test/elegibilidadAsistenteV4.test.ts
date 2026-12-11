import { describe, it, expect, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { evaluarPromocion, type Promocion, type ContextoCliente } from '@/lib/comercial/promociones';
import { normalizarElegibilidad, mejorPotencial } from '@/lib/comercial/elegibilidadAsistente';

// Caso real del QA: CUMPLEAÑOS 10 %, segmentos guardados, vigencia 10/12–31/12/2026, alquiler S/ 70.
const SEG = ['vip', 'frecuente', 'regular', 'nuevo', 'ocasional', 'inactivo', 'sin_operaciones'];
const base: Promocion = { id: 'p', nombre: 'CUMPLEAÑOS', tipo: 'cumpleanos', descuento_tipo: 'porcentaje', descuento_valor: 10, segmentos: SEG,
  vigencia_inicio: '2026-12-10', vigencia_fin: '2026-12-31', limite_por_cliente: 1, periodo_limite: 'anio', activo: true, version: 1 };
const sinSeg = { ...base, segmentos: [] };
const soloVip = { ...base, segmentos: ['vip'] };
const hoy = new Date('2026-12-10T20:00:00Z');
const c = (categoria: ContextoCliente['categoria']): ContextoCliente => ({ cumpleanos: { dia: 10, mes: 12 }, categoria, usos: [] });
const m = (p: Promocion, k: ContextoCliente) => { const e = evaluarPromocion(p, k, hoy); return e.elegible ? 'ok' : e.motivo; };

describe('Comercial V4 — cumpleaños y segmentos (mismas reglas que el servidor)', () => {
  it('ocasional con segmentos: elegible', () => expect(m(base, c('ocasional' as any))).toBe('ok'));
  it('ocasional sin segmentos: elegible', () => expect(m(sinSeg, c('ocasional' as any))).toBe('ok'));
  it('ocasional con promoción solo VIP: segmento no elegible', () => expect(m(soloVip, c('ocasional' as any))).toBe('segmento_no_elegible'));
  it('VIP con y sin segmentos: elegible', () => { expect(m(soloVip, c('vip' as any))).toBe('ok'); expect(m(sinSeg, c('vip' as any))).toBe('ok'); });
  it('excluido: no elegible con o sin segmentos', () => { expect(m(base, c('excluido' as any))).toBe('clasificacion_no_elegible'); expect(m(sinSeg, c('excluido' as any))).toBe('clasificacion_no_elegible'); });
  it('pendiente de revisión: no elegible con o sin segmentos', () => { expect(m(base, c('pendiente_revision' as any))).toBe('clasificacion_no_elegible'); expect(m(sinSeg, c('pendiente_revision' as any))).toBe('clasificacion_no_elegible'); });
  it('reproduce el defecto: sin conocer la categoría, una promoción con segmentos sale «segmento no elegible»', () => expect(m(base, c(null))).toBe('segmento_no_elegible'));
});

describe('Comercial V4 — respuesta del servidor en el asistente', () => {
  const fila = { promocion_id: 'p', nombre: 'CUMPLEAÑOS', tipo: 'cumpleanos', version: 1, elegible: true, motivo: null, importe_original: '70.00', descuento: '7.00', total: '63.00' };
  it('un error de consulta se propaga y no se convierte en «sin beneficios»', () => {
    expect(() => normalizarElegibilidad(null, { message: 'No autorizado' })).toThrow('No autorizado');
    expect(() => normalizarElegibilidad(null, null)).toThrow();
  });
  it('convierte importes y no expone la categoría', () => {
    const [e] = normalizarElegibilidad([{ ...fila, categoria: 'ocasional' }], null);
    expect(e).toMatchObject({ elegible: true, descuento: 7, total: 63, importe_original: 70 });
    expect('categoria' in e).toBe(false);
  });
  it('descuento potencial: la elegible de mayor descuento; ninguno si no hay elegibles', () => {
    const r = normalizarElegibilidad([fila, { ...fila, promocion_id: 'q', descuento: '10.00', total: '60.00' }, { ...fila, promocion_id: 'z', elegible: false, descuento: '0', total: '70' }], null);
    expect(mejorPotencial(r)?.promocion_id).toBe('q');
    expect(mejorPotencial(r.filter(x => !x.elegible))).toBeNull();
  });
});
