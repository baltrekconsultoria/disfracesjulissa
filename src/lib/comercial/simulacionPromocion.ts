import { saldo } from '@/lib/pagos';

/** Simulación de QA: solo para mostrar. Nunca se envía al registrar ni consume beneficios. */
export function simularMontos(importe: number, aCuenta: number, promo: { elegible: boolean; descuento: number } | null) {
  const descuento = promo && promo.elegible && importe > 0 ? Math.min(promo.descuento, importe) : 0;
  const total = Math.round((importe - descuento) * 100) / 100;
  return { descuento, total, saldo: saldo(total, aCuenta > 0 ? [{ monto: aCuenta }] : []) };
}
