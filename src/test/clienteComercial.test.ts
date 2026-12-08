import { beforeEach, describe, expect, it, vi } from 'vitest';
const m=vi.hoisted(()=>({getUser:vi.fn(),from:vi.fn(),select:vi.fn(),eq:vi.fn(),maybeSingle:vi.fn(),rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getUser:m.getUser},from:m.from,rpc:m.rpc}}));
import { consultarCumpleanos, guardarCumpleanos } from '@/lib/comercial/clienteComercial';
describe('servicio cumpleaños por RPC',()=>{
 beforeEach(()=>{vi.clearAllMocks();const chain={select:m.select,eq:m.eq,maybeSingle:m.maybeSingle};m.from.mockReturnValue(chain);m.select.mockReturnValue(chain);m.eq.mockReturnValue(chain);m.getUser.mockResolvedValue({data:{user:{id:'qa-user'}},error:null});});
 it('consulta y propaga error de permiso',async()=>{m.maybeSingle.mockResolvedValueOnce({data:{dia:29,mes:2,revision:1},error:null});expect((await consultarCumpleanos('qa'))?.dia).toBe(29);m.maybeSingle.mockResolvedValueOnce({data:null,error:new Error('denegado')});await expect(consultarCumpleanos('qa')).rejects.toThrow('denegado')});
 it('rechaza fecha y sesión ausente',async()=>{await expect(guardarCumpleanos('qa','31/02',null)).rejects.toThrow();m.getUser.mockResolvedValueOnce({data:{user:null},error:null});await expect(guardarCumpleanos('qa','29/02',null)).rejects.toThrow('Sesión requerida')});
 it('usa RPC una vez y propaga errores',async()=>{m.rpc.mockResolvedValueOnce({data:{ok:true,revision:1},error:null});expect(await guardarCumpleanos('qa','29/02',null)).toEqual({revision:1});expect(m.rpc).toHaveBeenCalledTimes(1);for(const msg of ['foreign key','permission denied']){m.rpc.mockResolvedValueOnce({data:null,error:new Error(msg)});await expect(guardarCumpleanos('qa','29/02',null)).rejects.toThrow(msg)}});
 it('exige revisión y rechaza conflicto',async()=>{m.rpc.mockResolvedValueOnce({data:{ok:true,revision:2},error:null});expect(await guardarCumpleanos('qa','28/02',1)).toEqual({revision:2});expect(m.rpc).toHaveBeenCalledWith('guardar_cumpleanos_revision',expect.objectContaining({p_revision:1}));m.rpc.mockResolvedValueOnce({data:{ok:false,code:'conflict'},error:null});await expect(guardarCumpleanos('qa','27/02',1)).rejects.toThrow('conflicto')});
});
