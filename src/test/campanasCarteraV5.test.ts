import { describe, expect, it, vi } from 'vitest';
import { segmentarCartera, consultarCartera } from '@/lib/comercial/campanasCartera';
const mocks = vi.hoisted(() => ({ clasificacion: vi.fn(), from: vi.fn(), rpc: vi.fn().mockResolvedValue({ data: [], error: null }) }));
vi.mock('@/lib/comercial/clasificacion', () => ({ fetchClasificacion: mocks.clasificacion }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }));
const rows = ['vip','frecuente','regular','nuevo','ocasional','inactivo','sin_operaciones','excluido','pendiente_revision','archivado'].map((categoria,i) => ({ cliente_id: String(i), categoria })) as Parameters<typeof segmentarCartera>[0];
const cumple = [{ cliente_id: '0', mes: 12 }, { cliente_id: '1', mes: 10 }, { cliente_id: '4', mes: 12 }];
describe('Cartera administrativa V5', () => {
 it('separa total, coincidencias, exclusiones, potencial y autorización', () => expect(segmentarCartera(rows,cumple,{ segmentos: [], meses: [] })).toMatchObject({ activos: 9, coinciden: 9, excluidos: 2, potenciales: 7, sinConsentimiento: 7, habilitados: 0 }));
 it.each(['vip','frecuente','regular','nuevo','ocasional','inactivo','sin_operaciones'] as const)('filtra %s sin requerir cumpleaños', categoria => expect(segmentarCartera(rows,[],{ segmentos: [categoria], meses: [] }).potenciales).toBe(1));
 it('filtra mes', () => expect(segmentarCartera(rows,cumple,{ segmentos: [], meses: [12] }).potenciales).toBe(2));
 it('combina categoría y mes', () => expect(segmentarCartera(rows,cumple,{ segmentos: ['vip','frecuente'], meses: [12] }).potenciales).toBe(1));
 it('no habilita excluidos o pendientes', () => expect(segmentarCartera(rows,cumple,{ segmentos: ['excluido','pendiente_revision'], meses: [] })).toMatchObject({ coinciden: 2, excluidos: 2, potenciales: 0, habilitados: 0 }));
 it('propaga error de V2 y no lee cumpleaños si no está autorizado', async () => { mocks.clasificacion.mockRejectedValueOnce(new Error('No autorizado')); await expect(consultarCartera()).rejects.toThrow('No autorizado'); expect(mocks.from).not.toHaveBeenCalled(); });
 it('propaga error de cumpleaños, no lo interpreta como ausente', async () => { mocks.clasificacion.mockResolvedValueOnce(rows); mocks.from.mockReturnValue({ select: () => ({ order: () => ({ range: async () => ({ data: null,error: new Error('Fallo cumpleaños') }) }) }) }); await expect(consultarCartera()).rejects.toThrow('Fallo cumpleaños'); });
 it('pagina cumpleaños sin truncar los 1000 primeros', async () => { mocks.clasificacion.mockResolvedValueOnce(rows); const range=vi.fn().mockResolvedValue({ data:[],error:null }).mockResolvedValueOnce({ data: Array.from({ length: 1000 },(_,i) => ({ cliente_id: String(i),mes: 1 })),error: null }).mockResolvedValueOnce({ data: [{ cliente_id: '1000',mes: 12 }],error: null }); mocks.from.mockImplementation((table: string) => { const builder={ select:()=>builder,order:()=>builder,range:table === 'cliente_cumpleanos' ? range : vi.fn().mockResolvedValue({ data:[],error:null }) }; return builder; }); expect((await consultarCartera()).cumpleanos).toHaveLength(1001); expect(range).toHaveBeenNthCalledWith(2,1000,1999); });
});


describe('Consentimiento y motivos sin ejecución V5', () => {
 const phone = [{ id:'0',telefono:'+51911111111' }];
 const grant = { id:'e1',cliente_id:'0',revision:1,estado:'otorgado' as const,telefono:'+51911111111',origen:'FORMULARIO',evidencia:'EVIDENCIA',texto_version:'V1',ocurrido_at:'2026-12-10T10:00:00-05:00',created_at:'2026-12-10T15:00:00Z',registrado_por:'ADMIN' };
 const filtros={ segmentos:['vip'] as const,meses:[] as number[] };
 const resumen=(records: Parameters<typeof segmentarCartera>[3], phones=phone) => segmentarCartera(rows,cumple,{ ...filtros,segmentos:['vip'] },records,phones,new Date('2026-12-11T15:00:00Z'));
 it('solo el consentimiento con evidencia para el número actual cuenta como habilitado', () => { const r=resumen([grant]); expect(r).toMatchObject({ potenciales:1,conConsentimiento:1,sinConsentimiento:0,habilitados:1 }); expect(r.motivos.envio_no_disponible).toBeUndefined(); });
 it('revocación prevalece sobre otorgamiento anterior independientemente del orden', () => expect(resumen([{ ...grant,id:'e2',revision:2,estado:'revocado' },grant])).toMatchObject({ conConsentimiento:0,motivos:{ consentimiento_revocado:1 } }));
 it('no presume consentimiento ausente', () => expect(resumen([])).toMatchObject({ conConsentimiento:0,motivos:{ consentimiento_ausente:1 } }));
 it('rechaza evidencia vacía aunque tenga estado otorgado', () => expect(resumen([{ ...grant,evidencia:'' }])).toMatchObject({ conConsentimiento:0,motivos:{ evidencia_incompleta:1 } }));
 it('rechaza fecha futura', () => expect(resumen([{ ...grant,ocurrido_at:'2099-01-01T10:00:00Z' }])).toMatchObject({ conConsentimiento:0,motivos:{ evidencia_incompleta:1 } }));
 it('rechaza teléfono cambiado', () => expect(resumen([grant],[{ id:'0',telefono:'+51922222222' }])).toMatchObject({ conConsentimiento:0,motivos:{ telefono_no_coincide:1 } }));
 it('rechaza número compartido incluso por otro segmento', () => expect(resumen([grant],[...phone,{ id:'1',telefono:'+51911111111' }])).toMatchObject({ conConsentimiento:0,motivos:{ telefono_compartido:1 } }));
 it('acepta identidad histórica equivalente en el resumen', () => expect(resumen([grant],[{ id:'0',telefono:'911111111' }])).toMatchObject({ conConsentimiento:1,habilitados:1 }));
 it('rechaza texto mezclado con dígitos en la ficha', () => expect(resumen([grant],[{ id:'0',telefono:'invalid911111111' }])).toMatchObject({ conConsentimiento:0,motivos:{ telefono_invalido:1 } }));
 it('detecta números compartidos en formatos históricos mixtos', () => expect(resumen([grant],[...phone,{ id:'1',telefono:'911 111 111' }])).toMatchObject({ conConsentimiento:0,motivos:{ telefono_compartido:1 } }));
 it('detalla exclusión y cada causa de revisión del servidor', () => expect(segmentarCartera([{ cliente_id:'x',categoria:'excluido' },{ cliente_id:'y',categoria:'pendiente_revision',motivos_revision:['documento_duplicado','identidad_inconsistente'] }],[],{ segmentos:[],meses:[] })).toMatchObject({ excluidos:2,motivos:{ marca_exclusion:1,pendiente_revision:1,documento_duplicado:1,identidad_inconsistente:1 } }));
 it('mes seleccionado distingue cumpleaños ausente de fuera de mes', () => expect(segmentarCartera(rows,cumple,{ segmentos:['vip','frecuente','regular'],meses:[12] })).toMatchObject({ potenciales:1,motivos:{ fuera_mes:1,cumpleanos_ausente:1 } }));
});

describe('BAJA prevalece en la proyección', () => {
 it('excluye fichas compartidas incluso ante otorgamiento posterior', () => {
  const grant = { id:'e',cliente_id:'0',revision:2,estado:'otorgado' as const,telefono:'+51900000001',origen:'QA',evidencia:'EVIDENCIA',texto_version:'QA',ocurrido_at:'2026-12-10T00:00:00Z',created_at:'2026-12-10T00:00:00Z',registrado_por:'QA' };
  const r=segmentarCartera([{cliente_id:'0',categoria:'vip'},{cliente_id:'1',categoria:'frecuente'}],[],{segmentos:[],meses:[]},[grant],[{id:'0',telefono:'900000001'},{id:'1',telefono:'+51 900 000 001'}],new Date('2026-12-11T00:00:00Z'),['0','1']);
  expect(r).toMatchObject({excluidos:2,potenciales:0,conConsentimiento:0,motivos:{baja_verificada:2},potencialesIds:[]});
 });
});

it('cierra la previsualización si no puede consultar bajas', async () => {
 mocks.clasificacion.mockResolvedValueOnce(rows);
 mocks.from.mockImplementation(() => { const b={select:()=>b,order:()=>b,eq:()=>b,range:async()=>({data:[],error:null})}; return b; });
 mocks.rpc.mockResolvedValueOnce({data:null,error:new Error('fallo sintético')});
 await expect(consultarCartera()).rejects.toThrow('No se pudo consultar las bajas verificadas');
});
