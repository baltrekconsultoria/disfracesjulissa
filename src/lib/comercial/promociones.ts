// Motor de elegibilidad de promociones (Comercial V4, etapa 1: simulación).
// Puro y sin red: el servidor deberá revalidar con las mismas reglas antes de consumir un beneficio.
import { round2 } from '@/lib/pagos';
import type { Categoria } from './clasificacion';

export type TipoPromocion = 'cumpleanos' | 'clasificacion' | 'general';
export type Promocion = {
  id: string; nombre: string; tipo: TipoPromocion;
  descuento_tipo: 'porcentaje' | 'monto'; descuento_valor: number;
  segmentos: string[]; vigencia_inicio: string | null; vigencia_fin: string | null;
  limite_por_cliente: number; periodo_limite: 'anio' | 'vigencia'; activo: boolean; version: number;
};
export type UsoPrevio = { promocion_id: string; periodo: string; estado: 'aplicado' | 'anulado_retenido' | 'restituido' };
export type ContextoCliente = {
  /** Cumpleaños confirmado (registrado). Una candidata pendiente NO cuenta. */
  cumpleanos: { dia: number; mes: number } | null;
  categoria: Categoria | null;
  usos: UsoPrevio[];
};
export type Evaluacion = { promocion: Promocion; elegible: boolean; motivo?: string; periodo: string };

export const NO_SEGMENTABLES: Categoria[] = ['pendiente_revision', 'excluido', 'archivado'];

/** Fecha (YYYY-MM-DD) en America/Lima. */
export function fechaLima(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function periodoDe(p: Promocion, hoy: string): string {
  return p.periodo_limite === 'anio' ? hoy.slice(0, 4) : 'vigencia';
}

export function evaluarPromocion(p: Promocion, c: ContextoCliente, ahora: Date): Evaluacion {
  const hoy = fechaLima(ahora);
  const periodo = periodoDe(p, hoy);
  const no = (motivo: string): Evaluacion => ({ promocion: p, elegible: false, motivo, periodo });
  if (!p.activo) return no('inactiva');
  if (p.vigencia_inicio && hoy < p.vigencia_inicio) return no('fuera_de_vigencia');
  if (p.vigencia_fin && hoy > p.vigencia_fin) return no('fuera_de_vigencia');
  if (c.categoria && NO_SEGMENTABLES.includes(c.categoria) && p.tipo !== 'general') return no('clasificacion_no_elegible');
  if (p.tipo === 'cumpleanos') {
    if (!c.cumpleanos) return no('sin_cumpleanos_confirmado');
    // Mes completo: un 29/02 es elegible en febrero también en años no bisiestos.
    if (c.cumpleanos.mes !== Number(hoy.slice(5, 7))) return no('fuera_del_mes');
  }
  if (p.tipo === 'clasificacion' && (!c.categoria || !p.segmentos.includes(c.categoria))) return no('segmento_no_elegible');
  if (p.tipo !== 'clasificacion' && p.segmentos.length && (!c.categoria || !p.segmentos.includes(c.categoria))) return no('segmento_no_elegible');
  // Un uso anulado se retiene (no se libera sin política aprobada); solo 'restituido' no cuenta.
  const usados = c.usos.filter(u => u.promocion_id === p.id && u.periodo === periodo && u.estado !== 'restituido').length;
  if (usados >= p.limite_por_cliente) return no('limite_utilizado');
  return { promocion: p, elegible: true, periodo };
}

export function evaluarPromociones(ps: Promocion[], c: ContextoCliente, ahora: Date): Evaluacion[] {
  return ps.map(p => evaluarPromocion(p, c, ahora));
}

/** Descuento sobre el importe del alquiler (nunca sobre la garantía). Nunca supera el importe. */
export function calcularDescuento(p: Pick<Promocion, 'descuento_tipo' | 'descuento_valor'>, importeAlquiler: number) {
  const original = round2(Math.max(0, Number(importeAlquiler) || 0));
  const bruto = p.descuento_tipo === 'porcentaje' ? original * Number(p.descuento_valor) / 100 : Number(p.descuento_valor);
  const descuento = round2(Math.min(original, Math.max(0, bruto)));
  return { original, descuento, total: round2(original - descuento) };
}

/** No acumulables: se aplica UNA sola promoción elegible, la elegida o en su defecto la de mayor descuento. */
export function elegirBeneficio(evals: Evaluacion[], importe: number, elegidaId?: string) {
  const ok = evals.filter(e => e.elegible);
  if (!ok.length) return null;
  const pick = elegidaId ? ok.find(e => e.promocion.id === elegidaId) : [...ok].sort((a, b) => calcularDescuento(b.promocion, importe).descuento - calcularDescuento(a.promocion, importe).descuento)[0];
  return pick ? { evaluacion: pick, ...calcularDescuento(pick.promocion, importe) } : null;
}

export const MOTIVO_PROMO_LABEL: Record<string, string> = {
  inactiva: 'Promoción inactiva', fuera_de_vigencia: 'Fuera de vigencia', clasificacion_no_elegible: 'Cliente en revisión o excluido',
  sin_cumpleanos_confirmado: 'Sin cumpleaños confirmado', fuera_del_mes: 'Fuera del mes de cumpleaños',
  segmento_no_elegible: 'Segmento no elegible', limite_utilizado: 'Beneficio ya utilizado en el periodo',
};
export const TIPO_PROMO_LABEL: Record<TipoPromocion, string> = { cumpleanos: 'Cumpleaños', clasificacion: 'Clasificación comercial', general: 'General' };
