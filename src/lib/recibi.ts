/**
 * Reglas puras de elegibilidad para la firma RECIBÍ.
 *
 * Fuente de verdad única compartida por:
 *  - useFirmarRecibi (mutación)
 *  - AlquilerDetailDialog (badge + acción de entrega)
 *  - Alquileres.tsx (badge de la tabla)
 *  - EntregaRecibiDialog (conteo de entregables)
 *
 * No cambia ninguna regla de negocio: sólo centraliza la que ya aplicaba la mutación.
 */

/** Estados de alquiler en los que la entrega/firma RECIBÍ tiene sentido. */
export const ESTADOS_RECIBI_ELEGIBLES = ["activo", "reservado"] as const;

export interface RecibiRow {
  estado?: string | null;
  firma_recibi?: string | null;
  requiere_traslado?: boolean | null;
  /** Traslado vinculado; admite objeto o arreglo (forma del embed de PostgREST). */
  traslados?: { estado?: string | null } | { estado?: string | null }[] | null;
  /** Alias usado por useAlquiler (traslado enriquecido en una segunda consulta). */
  traslado?: { estado?: string | null } | null;
}

/** El estado del alquiler admite firma RECIBÍ (no considera firma ni traslado). */
export function estadoAdmiteRecibi(estado?: string | null): boolean {
  return !!estado && (ESTADOS_RECIBI_ELEGIBLES as readonly string[]).includes(estado);
}

function trasladoDe(row: RecibiRow): { estado?: string | null } | null {
  if (row.traslado) return row.traslado;
  const t = row.traslados;
  if (Array.isArray(t)) return t[0] ?? null;
  return t ?? null;
}

/** El traslado interno vinculado aún no está recepcionado. */
export function trasladoPendiente(row: RecibiRow): boolean {
  if (!row.requiere_traslado) return false;
  const t = trasladoDe(row);
  return !t || t.estado !== "recepcionado";
}

/**
 * Elegibilidad efectiva: misma regla que aplica la mutación.
 * `forzarTrasladoPendiente` refleja la confirmación del operador para entregar
 * aunque el traslado interno no figure recepcionado.
 */
export function esElegibleRecibi(row: RecibiRow, forzarTrasladoPendiente = false): boolean {
  if (row.firma_recibi) return false;
  if (!estadoAdmiteRecibi(row.estado)) return false;
  if (!forzarTrasladoPendiente && trasladoPendiente(row)) return false;
  return true;
}

/** Cuenta cuántas filas del contrato se firmarían ahora. */
export function contarElegiblesRecibi(rows: RecibiRow[], forzarTrasladoPendiente = false): number {
  return rows.filter((r) => esElegibleRecibi(r, forzarTrasladoPendiente)).length;
}

/** ¿La UI debe mostrar "Pendiente firma RECIBÍ" para esta fila? */
export function muestraPendienteRecibi(row: RecibiRow & { contrato_generado_at?: string | null }): boolean {
  if (!row.contrato_generado_at) return false;
  if (row.firma_recibi) return false;
  return estadoAdmiteRecibi(row.estado);
}
