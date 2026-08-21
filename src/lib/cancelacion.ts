/**
 * Reglas puras de cancelación de contratos de alquiler.
 *
 * Internamente el estado es `anulado` (enum de BD); en UI se muestra "Cancelado".
 * La cancelación siempre opera sobre TODO el contrato (numero_contrato).
 *
 * Espejo exacto de la validación que aplica la RPC `cancelar_alquiler_contrato`.
 */

export const ESTADOS_CANCELABLES = ["activo", "reservado"] as const;
/** Traslados que ya tuvieron movimiento físico: bloquean la cancelación. */
export const TRASLADOS_BLOQUEANTES = ["en_transito", "en_destino", "recepcionado"] as const;
/** Traslados sin movimiento físico: se cancelan junto con el contrato. */
export const TRASLADOS_CANCELABLES = ["pendiente", "preparado"] as const;

export interface CancelacionRow {
  estado?: string | null;
  firma_recibi?: string | null;
  traslado?: { estado?: string | null } | null;
  traslados?: { estado?: string | null } | { estado?: string | null }[] | null;
}

export type CancelacionMotivo =
  | "sin_filas"
  | "recibi_firmado"
  | "estado_no_vigente"
  | "traslado_en_curso";

export interface CancelacionCheck {
  puede: boolean;
  motivo?: CancelacionMotivo;
  mensaje?: string;
}

function trasladoDe(row: CancelacionRow): { estado?: string | null } | null {
  if (row.traslado) return row.traslado;
  const t = row.traslados;
  if (Array.isArray(t)) return t[0] ?? null;
  return t ?? null;
}

export function estadoEsCancelable(estado?: string | null): boolean {
  return !!estado && (ESTADOS_CANCELABLES as readonly string[]).includes(estado);
}

/** Evalúa todas las filas del contrato. */
export function evaluarCancelacion(rows: CancelacionRow[]): CancelacionCheck {
  if (!rows.length) {
    return { puede: false, motivo: "sin_filas", mensaje: "El contrato no tiene disfraces registrados." };
  }
  if (rows.some((r) => !!r.firma_recibi)) {
    return {
      puede: false,
      motivo: "recibi_firmado",
      mensaje:
        "El contrato ya tiene firma RECIBÍ: los disfraces fueron entregados. Corresponde registrar la devolución, no la cancelación.",
    };
  }
  const noVigentes = rows.filter((r) => !estadoEsCancelable(r.estado));
  if (noVigentes.length > 0) {
    const estados = Array.from(new Set(noVigentes.map((r) => r.estado ?? "—"))).join(", ");
    return {
      puede: false,
      motivo: "estado_no_vigente",
      mensaje: `El contrato ya no está vigente (estado: ${estados}). No se puede cancelar.`,
    };
  }
  const enCurso = rows
    .map(trasladoDe)
    .filter((t) => !!t && (TRASLADOS_BLOQUEANTES as readonly string[]).includes(t!.estado ?? ""));
  if (enCurso.length > 0) {
    const estados = Array.from(new Set(enCurso.map((t) => t!.estado ?? "—"))).join(", ");
    return {
      puede: false,
      motivo: "traslado_en_curso",
      mensaje: `El traslado interno ya tuvo movimiento físico (estado: ${estados}). Primero debe resolverse el retorno del disfraz.`,
    };
  }
  return { puede: true };
}

/** Traslados que se cancelarían junto con el contrato. */
export function contarTrasladosACancelar(rows: CancelacionRow[]): number {
  return rows.filter((r) => {
    const t = trasladoDe(r);
    return !!t && (TRASLADOS_CANCELABLES as readonly string[]).includes(t.estado ?? "");
  }).length;
}

/** ¿La UI debe ofrecer la acción "Cancelar alquiler" para esta fila? */
export function muestraAccionCancelar(row: CancelacionRow): boolean {
  return estadoEsCancelable(row.estado) && !row.firma_recibi;
}

export const MOTIVO_MIN_LEN = 5;

export function motivoValido(motivo: string): boolean {
  return motivo.trim().length >= MOTIVO_MIN_LEN;
}
