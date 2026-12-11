import { supabase } from '@/integrations/supabase/client';
import { validarBorrador, type Campana } from './campanas';

// Enable only after the prepared SQL is authorized, applied and independently verified.
export const ALMACEN_CAMPANAS_HABILITADO = false;
export type CampanaGuardada = { id: string; contenido: Campana; estado: 'borrador' | 'cancelada' | 'archivada'; revision: number; updated_at: string };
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
// Generated types remain untouched until the migration is applied.
export const almacenCampanas = crearAlmacenCampanas((name, args) => (supabase.rpc as unknown as Rpc)(name, args), ALMACEN_CAMPANAS_HABILITADO);
export function duplicarCampana(c: Campana): Campana { return { ...structuredClone(c), id: crypto.randomUUID(), nombre: `${c.nombre} — COPIA`, estado: 'borrador' }; }
