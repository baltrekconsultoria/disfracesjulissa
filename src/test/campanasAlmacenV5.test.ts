import { describe, expect, it, vi } from 'vitest';
import { ALMACEN_CAMPANAS_HABILITADO, crearAlmacenCampanas, duplicarCampana } from '@/lib/comercial/campanasAlmacen';
import type { Campana } from '@/lib/comercial/campanas';
const c: Campana = { id:'00000000-0000-0000-0000-000000000001',nombre:'QA',objetivo:'QA',descripcion:'',segmentos:['vip'],meses:[12],promocion:null,mensaje:'QA',plantilla:'',desde:'2026-12-01',hasta:'2026-12-31',programacion:'',estado:'borrador' };
describe('Almacenamiento preparado V5', () => {
 it('habilita solo almacenamiento; el adaptador apagado sigue sin llamadas', async () => { expect(ALMACEN_CAMPANAS_HABILITADO).toBe(true); const rpc=vi.fn(); const a=crearAlmacenCampanas(rpc,false); await expect(a.guardar(c,null)).rejects.toThrow('pendiente'); await expect(a.listar()).rejects.toThrow('pendiente'); await expect(a.cambiarEstado({ id:c.id,contenido:c,revision:1,estado:'borrador',updated_at:'' },'archivada')).rejects.toThrow('pendiente'); expect(rpc).not.toHaveBeenCalled(); });
 it('duplica sin compartir filtros ni conservar id', () => { const copy=duplicarCampana(c); expect(copy.id).not.toBe(c.id); expect(copy.estado).toBe('borrador'); expect(copy.meses).toEqual([12]); copy.meses.push(1); expect(c.meses).toEqual([12]); });
 it('prepara edición con revisión y condiciones intactas', async () => { const rpc=vi.fn().mockResolvedValue({ data:{ id:c.id,revision:2 },error:null }); expect(await crearAlmacenCampanas(rpc,true).guardar(c,1)).toEqual({ id:c.id,revision:2 }); expect(rpc).toHaveBeenCalledWith('guardar_campana_v5',{ p_id:c.id,p_contenido:c,p_revision:1,p_estado:'borrador' }); });
 it('no disfraza errores de recuperación como lista vacía', async () => { await expect(crearAlmacenCampanas(vi.fn().mockResolvedValue({ data:null,error:{ message:'No autorizado' } }),true).listar()).rejects.toThrow('No autorizado'); });
 it('rechaza aprobación antes de consultar', async () => { const rpc=vi.fn(); await expect(crearAlmacenCampanas(rpc,true).guardar({ ...c,estado:'aprobada' },null)).rejects.toThrow('Solo'); expect(rpc).not.toHaveBeenCalled(); });
});
