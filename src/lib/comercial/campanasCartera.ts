import { supabase } from '@/integrations/supabase/client';
import { fetchClasificacion, type Clasificacion } from './clasificacion';
import type { Campana } from './campanas';
import { ALMACEN_CAMPANAS_HABILITADO } from './campanasAlmacen';
import type { Consentimiento } from './consentimientoPromocional';
import { normalizarTelefonoV5 as normalizarTelefonoE164 } from './telefonoV5';

export type ResumenCartera = { activos: number; coinciden: number; excluidos: number; potenciales: number; sinConsentimiento: number; conConsentimiento: number; habilitados: number; motivos: Record<string, number>; potencialesIds?: string[] };
/** Administrative, read-only V2 projection. No promotional opt-in or CRM identity is inferred. */
export const MOTIVOS_CARTERA: Record<string,string> = {
  fuera_segmento: 'Fuera de los segmentos seleccionados', cumpleanos_ausente: 'Sin cumpleaños registrado para el filtro de mes',
  fuera_mes: 'Cumpleaños fuera de los meses seleccionados', marca_exclusion: 'Exclusión administrativa',
  pendiente_revision: 'Pendiente de revisión comercial', documento_duplicado: 'Documento duplicado',
  identidad_inconsistente: 'Identidad contractual inconsistente', volumen_atipico: 'Volumen atípico sin confirmar',
  baja_verificada: 'Número con BAJA verificada: excluido de comunicaciones',
  consentimiento_ausente: 'Sin registro de consentimiento promocional', consentimiento_revocado: 'Consentimiento revocado',
  evidencia_incompleta: 'Consentimiento sin evidencia, origen, usuario o fecha válidos', telefono_no_coincide: 'Número autorizado distinto del actual',
  telefono_invalido: 'Teléfono actual inválido', telefono_compartido: 'Teléfono actual compartido entre clientes activos',
  envio_no_disponible: 'Integración de envío no disponible: ejecución bloqueada',
};
export function segmentarCartera(
  rows: (Pick<Clasificacion, 'cliente_id' | 'categoria'> & Partial<Pick<Clasificacion,'motivos_revision'>>)[],
  cumpleanos: { cliente_id: string; mes: number }[], filtros: Pick<Campana, 'segmentos' | 'meses'>,
  consentimientos: Consentimiento[] = [], telefonos: { id: string; telefono: string | null }[] = [], ahora = new Date(), bajas: string[] = [],
): ResumenCartera {
  const bajasSet = new Set(bajas);
  const meses = new Map(cumpleanos.map(c => [c.cliente_id, c.mes]));
  const activos = rows.filter(r => r.categoria !== 'archivado');
  const latest = new Map<string,Consentimiento>();
  consentimientos.forEach(c => { if (!latest.has(c.cliente_id) || latest.get(c.cliente_id)!.revision<c.revision) latest.set(c.cliente_id,c); });
  const phones = new Map(telefonos.map(c => [c.id,normalizarTelefonoE164(c.telefono)]));
  const counts = new Map<string,number>();
  activos.forEach(c => { const phone=phones.get(c.cliente_id); if (phone) counts.set(phone,(counts.get(phone) ?? 0)+1); });
  const motivos: Record<string,number> = {}; const motivo = (m: string) => { motivos[m]=(motivos[m] ?? 0)+1; };
  let coinciden=0, excluidos=0, potenciales=0, conConsentimiento=0; const potencialesIds: string[] = [];
  activos.forEach(r => {
    if (filtros.segmentos.length && !filtros.segmentos.includes(r.categoria)) { motivo('fuera_segmento'); return; }
    if (filtros.meses.length && !filtros.meses.includes(meses.get(r.cliente_id) ?? 0)) { motivo(meses.has(r.cliente_id) ? 'fuera_mes' : 'cumpleanos_ausente'); return; }
    coinciden++;
    if (r.categoria==='excluido') { excluidos++; motivo('marca_exclusion'); return; }
    if (r.categoria==='pendiente_revision') { excluidos++; motivo('pendiente_revision'); (r.motivos_revision ?? []).forEach(motivo); return; }
    if (bajasSet.has(r.cliente_id)) { excluidos++; motivo('baja_verificada'); return; }
    potenciales++; potencialesIds.push(r.cliente_id);
    const c = latest.get(r.cliente_id); const phone = phones.get(r.cliente_id);
    if (!c) motivo('consentimiento_ausente');
    else if (c.estado==='revocado') motivo('consentimiento_revocado');
    else if (c.estado!=='otorgado' || !c.evidencia?.trim() || !c.origen?.trim() || !c.texto_version?.trim() || !c.registrado_por || !Number.isFinite(new Date(c.ocurrido_at).getTime()) || new Date(c.ocurrido_at)>ahora) motivo('evidencia_incompleta');
    else if (!phone) motivo('telefono_invalido');
    else if (normalizarTelefonoE164(c.telefono)!==phone) motivo('telefono_no_coincide');
    else if ((counts.get(phone) ?? 0)>1) motivo('telefono_compartido');
    else conConsentimiento++;
    motivo('envio_no_disponible');
  });
  return { activos: activos.length, coinciden, excluidos, potenciales, sinConsentimiento: potenciales-conConsentimiento, conConsentimiento, habilitados: 0, motivos, potencialesIds };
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
  const consentimientos: Consentimiento[] = [];
  const telefonos: { id: string; telefono: string | null }[] = [];
  if (ALMACEN_CAMPANAS_HABILITADO) {
    for (let offset=0; ; offset+=1000) {
      const { data,error } = await supabase.from('consentimientos_promocionales').select('*').order('cliente_id').order('revision').range(offset,offset+999);
      if (error) throw error;
      consentimientos.push(...((data ?? []) as Consentimiento[]));
      if ((data ?? []).length<1000) break;
    }
    // Numbers needed only to validate recorded evidence; never displayed in the audience summary.
    if (consentimientos.length) for (let offset=0; ; offset+=1000) {
      const { data,error } = await supabase.from('clientes').select('id,telefono').eq('activo',true).order('id').range(offset,offset+999);
      if (error) throw error;
      telefonos.push(...(data ?? []));
      if ((data ?? []).length<1000) break;
    }
  }
  const bajas: string[] = [];
  if (ALMACEN_CAMPANAS_HABILITADO) {
    const { data, error } = await supabase.rpc('clientes_con_baja_v5' as never);
    if (error || !Array.isArray(data)) throw new Error('No se pudo consultar las bajas verificadas.');
    bajas.push(...data as string[]);
  }
  return { clasificacion, cumpleanos, consentimientos, telefonos, bajas };
}
