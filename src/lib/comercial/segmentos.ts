export type Metricas = { contratos: number; diasDesdeUltima: number | null; totalContractual: number | null };
export type ReglasEjecutables = { minimoFrecuente: number; minimoVip: number; diasInactivo: number };
// Parámetros aportados por el caller; no existe configuración ni umbral productivo.
export function clasificar(m: Metricas, r: ReglasEjecutables): 'nuevo' | 'frecuente' | 'vip' | 'inactivo' | 'sin_clasificar' {
  if (![r.minimoFrecuente,r.minimoVip,r.diasInactivo].every(Number.isFinite) || r.minimoFrecuente < 1 || r.minimoVip < r.minimoFrecuente || r.diasInactivo < 1) throw new Error('Reglas inválidas');
  if (m.contratos === 0) return 'nuevo';
  if (m.diasDesdeUltima === null || m.diasDesdeUltima < 0) return 'sin_clasificar';
  if (m.diasDesdeUltima >= r.diasInactivo) return 'inactivo';
  if (m.contratos >= r.minimoVip) return 'vip';
  if (m.contratos >= r.minimoFrecuente) return 'frecuente';
  return 'sin_clasificar';
}
