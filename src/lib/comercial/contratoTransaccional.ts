// Comercial V4 etapa 2 — creación transaccional del contrato con beneficio.
// La RPC `crear_contrato_transaccional` está aplicada (migraciones 0023–0025).
// Habilitación controlada: solo los contratos CON promoción usan la RPC; los demás siguen el flujo histórico.
import { round2 } from '@/lib/pagos';

export const CREACION_TRANSACCIONAL_HABILITADA = true;

/** Ruta de creación: la RPC transaccional solo cuando se aplica una promoción. */
export function usarCreacionTransaccional(promocion: unknown, habilitada = CREACION_TRANSACCIONAL_HABILITADA): boolean {
  return habilitada && promocion != null;
}

/** Total neto a cobrar: el de la promoción elegida, nunca recalculado aquí. */
export function totalNeto(total: number, promocion: { importe_original: number; total: number } | null | undefined): number {
  return promocion && promocion.importe_original === total ? round2(promocion.total) : round2(total);
}

export type PromocionSeleccionada = { id: string; version: number; importe_original: number; descuento: number; total: number };

/** Importes a imprimir: siempre los guardados en el contrato, nunca recalculados con reglas vigentes. */
export function montosContrato(total: number | null | undefined, importeOriginal?: number | null, descuento?: number | null) {
  const t = round2(Number(total ?? 0));
  const d = descuento != null ? round2(Number(descuento)) : 0;
  if (!(d > 0) || importeOriginal == null) return { total: t, conDescuento: false as const };
  return { total: t, conDescuento: true as const, original: round2(Number(importeOriginal)), descuento: d };
}

const MOTIVOS: Record<string, string> = {
  version: 'La promoción cambió mientras completabas el contrato. Revisa los importes y vuelve a confirmar.',
  importes: 'Los importes de la promoción ya no coinciden. Revisa los importes y vuelve a confirmar.',
  limite_utilizado: 'El cliente ya utilizó este beneficio en el periodo.',
  inactiva: 'La promoción ya no está activa.',
  fuera_de_vigencia: 'La promoción ya no está vigente.',
};

/** Traduce los rechazos de la RPC; null si el error no es de promoción. */
export function mensajeRechazoPromocion(err: { message?: string; details?: string } | null | undefined): string | null {
  if (!err?.message) return null;
  if (err.message !== 'PROMOCION_CAMBIO' && err.message !== 'PROMOCION_NO_ELEGIBLE') return null;
  return MOTIVOS[err.details ?? ''] ?? 'El cliente ya no es elegible para esta promoción. Revisa los importes y vuelve a confirmar.';
}
