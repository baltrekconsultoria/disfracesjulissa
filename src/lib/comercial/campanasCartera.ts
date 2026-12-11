import { supabase } from '@/integrations/supabase/client';
import { fetchClasificacion, type Clasificacion } from './clasificacion';
import type { Campana } from './campanas';

export type ResumenCartera = { activos: number; coinciden: number; excluidos: number; potenciales: number; sinConsentimiento: number; habilitados: number };
/** Administrative, read-only V2 projection. No promotional opt-in or CRM identity is inferred. */
export function segmentarCartera(rows: Pick<Clasificacion, 'cliente_id' | 'categoria'>[], cumpleanos: { cliente_id: string; mes: number }[], filtros: Pick<Campana, 'segmentos' | 'meses'>): ResumenCartera {
  const meses = new Map(cumpleanos.map(c => [c.cliente_id, c.mes]));
  const activos = rows.filter(r => r.categoria !== 'archivado');
  const coinciden = activos.filter(r => (!filtros.segmentos.length || filtros.segmentos.includes(r.categoria)) && (!filtros.meses.length || filtros.meses.includes(meses.get(r.cliente_id) ?? 0)));
  const excluidos = coinciden.filter(r => ['excluido', 'pendiente_revision'].includes(r.categoria)).length;
  const potenciales = coinciden.length - excluidos;
  return { activos: activos.length, coinciden: coinciden.length, excluidos, potenciales, sinConsentimiento: potenciales, habilitados: 0 };
}
export async function consultarCartera() {
  const clasificacion = await fetchClasificacion(); // RPC enforces administrator access.
  const cumpleanos: { cliente_id: string; mes: number }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from('cliente_cumpleanos').select('cliente_id,mes').order('cliente_id').range(offset, offset + 999);
    if (error) throw error;
    cumpleanos.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return { clasificacion, cumpleanos };
}
