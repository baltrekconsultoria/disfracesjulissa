export interface PagoLike {
  monto: number | string | null;
  anulado_at?: string | null;
}

export type EstadoPago = "PENDIENTE" | "PARCIAL" | "CANCELADO";

/** Redondeo monetario a 2 decimales, evitando errores de coma flotante. */
export function round2(v: number): number {
  return Math.round((Number(v) + Number.EPSILON) * 100) / 100;
}

/** Suma de los pagos vigentes (no anulados). */
export function totalPagado(pagos: PagoLike[] | null | undefined): number {
  if (!pagos?.length) return 0;
  return round2(
    pagos
      .filter((p) => !p.anulado_at)
      .reduce((acc, p) => acc + Number(p.monto ?? 0), 0)
  );
}

/** Saldo pendiente del contrato. Nunca negativo. */
export function saldo(total: number | null | undefined, pagos: PagoLike[] | null | undefined): number {
  const t = Number(total ?? 0);
  return round2(Math.max(0, t - totalPagado(pagos)));
}

/** Excedente pagado por encima del total (vuelto a entregar). */
export function excedente(total: number | null | undefined, pagos: PagoLike[] | null | undefined): number {
  const t = Number(total ?? 0);
  return round2(Math.max(0, totalPagado(pagos) - t));
}

export function estadoPago(
  total: number | null | undefined,
  pagos: PagoLike[] | null | undefined
): EstadoPago {
  const t = round2(Number(total ?? 0));
  const p = totalPagado(pagos);
  if (p <= 0) return "PENDIENTE";
  if (t > 0 && p >= t) return "CANCELADO";
  return "PARCIAL";
}

export interface ValidacionPago {
  ok: boolean;
  error?: string;
  monto: number;
}

/**
 * Valida un monto a registrar contra el saldo pendiente.
 * No se permite cobrar de más: el sistema obliga a registrar como máximo el saldo.
 */
export function validarMontoPago(
  input: number | string | null | undefined,
  saldoPendiente: number
): ValidacionPago {
  const monto = round2(Number(input ?? 0));
  if (!Number.isFinite(monto) || monto <= 0) {
    return { ok: false, error: "Ingrese un monto mayor a cero", monto: 0 };
  }
  if (round2(saldoPendiente) <= 0) {
    return { ok: false, error: "El contrato ya está cancelado", monto };
  }
  if (monto > round2(saldoPendiente)) {
    return {
      ok: false,
      error: `El monto supera el saldo pendiente (S/ ${round2(saldoPendiente).toFixed(2)})`,
      monto,
    };
  }
  return { ok: true, monto };
}

export const MEDIOS_PAGO = ["EFECTIVO", "YAPE", "PLIN", "TRANSFERENCIA", "TARJETA", "OTRO"] as const;

export function money(v: number | null | undefined): string {
  return `S/ ${Number(v ?? 0).toFixed(2)}`;
}
