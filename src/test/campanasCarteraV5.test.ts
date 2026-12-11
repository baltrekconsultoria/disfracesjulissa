import { describe, expect, it, vi } from 'vitest';
import { segmentarCartera, consultarCartera } from '@/lib/comercial/campanasCartera';
const mocks = vi.hoisted(() => ({ clasificacion: vi.fn(), from: vi.fn() }));
vi.mock('@/lib/comercial/clasificacion', () => ({ fetchClasificacion: mocks.clasificacion }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mocks.from } }));
const rows = ['vip','frecuente','regular','nuevo','ocasional','inactivo','sin_operaciones','excluido','pendiente_revision','archivado'].map((categoria,i) => ({ cliente_id: String(i), categoria })) as Parameters<typeof segmentarCartera>[0];
const cumple = [{ cliente_id: '0', mes: 12 }, { cliente_id: '1', mes: 10 }, { cliente_id: '4', mes: 12 }];
describe('Cartera administrativa V5', () => {
 it('separa total, coincidencias, exclusiones, potencial y autorización', () => expect(segmentarCartera(rows,cumple,{ segmentos: [], meses: [] })).toEqual({ activos: 9, coinciden: 9, excluidos: 2, potenciales: 7, sinConsentimiento: 7, habilitados: 0 }));
 it.each(['vip','frecuente','regular','nuevo','ocasional','inactivo','sin_operaciones'] as const)('filtra %s sin requerir cumpleaños', categoria => expect(segmentarCartera(rows,[],{ segmentos: [categoria], meses: [] }).potenciales).toBe(1));
 it('filtra mes', () => expect(segmentarCartera(rows,cumple,{ segmentos: [], meses: [12] }).potenciales).toBe(2));
 it('combina categoría y mes', () => expect(segmentarCartera(rows,cumple,{ segmentos: ['vip','frecuente'], meses: [12] }).potenciales).toBe(1));
 it('no habilita excluidos o pendientes', () => expect(segmentarCartera(rows,cumple,{ segmentos: ['excluido','pendiente_revision'], meses: [] })).toMatchObject({ coinciden: 2, excluidos: 2, potenciales: 0, habilitados: 0 }));
 it('propaga error de V2 y no lee cumpleaños si no está autorizado', async () => { mocks.clasificacion.mockRejectedValueOnce(new Error('No autorizado')); await expect(consultarCartera()).rejects.toThrow('No autorizado'); expect(mocks.from).not.toHaveBeenCalled(); });
 it('propaga error de cumpleaños, no lo interpreta como ausente', async () => { mocks.clasificacion.mockResolvedValueOnce(rows); mocks.from.mockReturnValue({ select: () => ({ order: () => ({ range: async () => ({ data: null,error: new Error('Fallo cumpleaños') }) }) }) }); await expect(consultarCartera()).rejects.toThrow('Fallo cumpleaños'); });
 it('pagina cumpleaños sin truncar los 1000 primeros', async () => { mocks.clasificacion.mockResolvedValueOnce(rows); const range=vi.fn().mockResolvedValueOnce({ data: Array.from({ length: 1000 },(_,i) => ({ cliente_id: String(i),mes: 1 })),error: null }).mockResolvedValueOnce({ data: [{ cliente_id: '1000',mes: 12 }],error: null }); mocks.from.mockReturnValue({ select: () => ({ order: () => ({ range }) }) }); expect((await consultarCartera()).cumpleanos).toHaveLength(1001); expect(range).toHaveBeenLastCalledWith(1000,1999); });
});
