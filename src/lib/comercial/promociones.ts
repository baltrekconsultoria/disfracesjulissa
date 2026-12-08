// Pure QA model. Amounts are non-negative integer cents; no side effects or persistence.
export type Promocion = { tipo: 'porcentaje' | 'fijo'; valor: number; desde: string; hasta: string; acumulable: boolean };
export type Estado = { estado: 'disponible' | 'reservado' | 'consumido' | 'cancelado'; solicitud?: string; contrato?: string };
const fecha = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s+'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === s;
};
export function calcularDescuento(base: number, promo: Promocion, hoy: string): number {
  if (!Number.isSafeInteger(base) || base < 0 || !Number.isSafeInteger(promo.valor) || promo.valor < 0 ||
      !fecha(hoy) || !fecha(promo.desde) || !fecha(promo.hasta) || promo.desde > promo.hasta ||
      (promo.tipo !== 'fijo' && promo.tipo !== 'porcentaje') || (promo.tipo === 'porcentaje' && promo.valor > 100)) throw new Error('Datos inválidos');
  if (hoy < promo.desde || hoy > promo.hasta) return 0;
  // BigInt avoids floating-point overflow and implements half-up rounding to cents.
  const descuento = promo.tipo === 'fijo' ? BigInt(promo.valor) : (BigInt(base) * BigInt(promo.valor) + 50n) / 100n;
  return Number(descuento > BigInt(base) ? BigInt(base) : descuento);
}
export function reservar(actual: Estado, solicitud: string, contrato: string): Estado {
  if (!solicitud || !contrato) throw new Error('Identidad requerida');
  if (actual.estado === 'reservado' && actual.solicitud === solicitud && actual.contrato === contrato) return actual;
  if (actual.estado !== 'disponible') throw new Error('Beneficio no disponible');
  return { estado: 'reservado', solicitud, contrato };
}
export function consumir(actual: Estado, solicitud: string, contrato: string): Estado {
  if (actual.estado === 'consumido' && actual.solicitud === solicitud && actual.contrato === contrato) return actual;
  if (actual.estado !== 'reservado' || actual.solicitud !== solicitud || actual.contrato !== contrato) throw new Error('Reserva inválida');
  return { ...actual, estado: 'consumido' };
}
export function cancelar(actual: Estado, solicitud: string, contrato: string): Estado {
  if (actual.estado === 'cancelado' && actual.solicitud === solicitud && actual.contrato === contrato) return actual;
  if (actual.estado !== 'reservado' || actual.solicitud !== solicitud || actual.contrato !== contrato) throw new Error('Cancelación requiere reserva');
  return { ...actual, estado: 'cancelado' };
}
export function combinar(descuentos: number[], acumulables: boolean[]): number {
  if (descuentos.length !== acumulables.length || descuentos.some(x => !Number.isSafeInteger(x) || x < 0)) throw new Error('Datos inválidos');
  if (descuentos.length > 1 && acumulables.some(x => !x)) throw new Error('Acumulación no permitida');
  const total = descuentos.reduce((sum,x)=>sum+BigInt(x),0n);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Importe excesivo');
  return Number(total);
}

/** QA rule building block only; usedYears must come from authoritative storage. */
export function cumpleanosElegible(mes: number, hoy: string, usedYears: readonly number[]): boolean {
  if (!Number.isInteger(mes) || mes < 1 || mes > 12 || !fecha(hoy) ||
      usedYears.some(y => !Number.isInteger(y) || y < 1)) throw new Error('Datos inválidos');
  return Number(hoy.slice(5,7)) === mes && !usedYears.includes(Number(hoy.slice(0,4)));
}
