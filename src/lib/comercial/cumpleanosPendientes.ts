// V3 — reglas de presentación de la pestaña operativa «Cumpleaños pendientes». Sin escrituras.
export type EstadoSolicitud = 'preparada' | 'bot_iniciado' | 'respuesta_candidata' | 'confirmada' | 'omitida' | 'rechazada' | 'vencida' | 'cancelada';
export type GrupoIndicador = 'pendientes' | 'candidatas' | 'confirmadas' | 'omitidas' | 'vencidas';

export const ESTADO_LABEL: Record<string, string> = {
  preparada: 'Preparada', bot_iniciado: 'Esperando respuesta', respuesta_candidata: 'Respuesta por confirmar',
  confirmada: 'Confirmada', omitida: 'Omitida', rechazada: 'Rechazada', vencida: 'Vencida', cancelada: 'Cancelada',
};

export const GRUPO_ESTADOS: Record<GrupoIndicador, EstadoSolicitud[]> = {
  pendientes: ['preparada', 'bot_iniciado'], candidatas: ['respuesta_candidata'], confirmadas: ['confirmada'], omitidas: ['omitida'], vencidas: ['vencida'],
};

export function contarIndicadores(filas: { estado: string }[]): Record<GrupoIndicador, number> {
  const r = { pendientes: 0, candidatas: 0, confirmadas: 0, omitidas: 0, vencidas: 0 } as Record<GrupoIndicador, number>;
  for (const f of filas) for (const g of Object.keys(GRUPO_ESTADOS) as GrupoIndicador[]) if ((GRUPO_ESTADOS[g] as string[]).includes(f.estado)) r[g]++;
  return r;
}

export const fechaDDMM = (dia?: number | null, mes?: number | null) => dia && mes ? `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}` : null;

/** Solo un administrador puede confirmar, solo una respuesta candidata vigente con fecha y nunca si el cliente ya tiene cumpleaños. */
export function puedeConfirmar(s: { estado: string; respuesta_dia?: number | null; respuesta_mes?: number | null }, esAdmin: boolean, clienteTieneCumple: boolean): boolean {
  return esAdmin && !clienteTieneCumple && s.estado === 'respuesta_candidata' && !!fechaDDMM(s.respuesta_dia, s.respuesta_mes);
}

export const enlaceLead = (base: string | null | undefined, leadId: number | string | null | undefined) =>
  base && leadId && /^\d+$/.test(String(leadId)) ? `${base}/leads/detail/${leadId}` : null;
