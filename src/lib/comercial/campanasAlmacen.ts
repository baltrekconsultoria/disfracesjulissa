import { supabase } from '@/integrations/supabase/client';
import { validarBorrador, type Campana } from './campanas';
import type { EstadoFlujo } from './campanasEjecucion';

// Administrative storage authorized and verified; no execution or sending adapter.
export const ALMACEN_CAMPANAS_HABILITADO = true;
export type CampanaGuardada = { id: string; contenido: Campana; estado: EstadoFlujo; revision: number; updated_at: string; created_at?: string; created_by?: string; updated_by?: string };
type Rpc = (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
export function crearAlmacenCampanas(rpc: Rpc, habilitado: boolean) {
  async function llamar(name: string, args?: Record<string, unknown>) {
    if (!habilitado) throw new Error('Almacenamiento pendiente de autorización. El borrador solo se conserva en esta sesión.');
    const { data, error } = await rpc(name, args);
    if (error) throw new Error(error.message);
    return data;
  }
  return {
    listar: async () => await llamar('listar_campanas_v5') as CampanaGuardada[],
    guardar: async (c: Campana, revision: number | null) => {
      const error = validarBorrador(c); if (error) throw new Error(error);
      return await llamar('guardar_campana_v5', { p_id: c.id, p_contenido: c, p_revision: revision, p_estado: 'borrador' }) as CampanaGuardada;
    },
    cambiarEstado: async (c: CampanaGuardada, estado: 'cancelada' | 'archivada') => await llamar('guardar_campana_v5', { p_id: c.id, p_contenido: c.contenido, p_revision: c.revision, p_estado: estado }) as CampanaGuardada,
  };
}
export const almacenCampanas = crearAlmacenCampanas((name, args) => {
  if (name === 'listar_campanas_v5') return supabase.rpc('listar_campanas_v5');
  return supabase.rpc('guardar_campana_v5', args as Parameters<typeof supabase.rpc<'guardar_campana_v5'>>[1]);
}, ALMACEN_CAMPANAS_HABILITADO);
export function duplicarCampana(c: Campana): Campana { return { ...structuredClone(c), id: crypto.randomUUID(), nombre: `${c.nombre} — COPIA`, estado: 'borrador' }; }
