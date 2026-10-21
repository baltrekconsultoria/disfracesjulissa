// Conversión de fecha de negocio (Perú) al epoch que Kommo guarda en campos type=date.
// La cuenta Kommo usa America/Lima (UTC-5, sin horario de verano): el día D se envía como
// D 00:00 en Lima = D 05:00 UTC. Construido con Date.UTC → no depende de la zona del runtime.
const ISO_PREFIX = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/;
const LIMA_OFFSET_HORAS = 5;

/** Devuelve epoch (segundos) de 00:00 America/Lima para la fecha, o null si es inválida. */
export function fechaNegocioAKommoEpoch(raw: string | null | undefined): number | null {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(ISO_PREFIX);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const base = new Date(Date.UTC(y, mo - 1, d));
  // Sin rollover silencioso: 2026-02-31 no se convierte en marzo.
  if (base.getUTCFullYear() !== y || base.getUTCMonth() !== mo - 1 || base.getUTCDate() !== d) return null;
  return Date.UTC(y, mo - 1, d, LIMA_OFFSET_HORAS, 0, 0) / 1000;
}

/**
 * Fecha de negocio para textos (notas Kommo): YYYY-MM-DD → DD/MM/YYYY, sin proyectar a hora.
 * Las fechas de recojo/devolución son fecha-only (00:00 UTC); nunca se infiere una hora.
 */
export function fechaNegocioTexto(raw: string | null | undefined, fallback = '—'): string {
  if (fechaNegocioAKommoEpoch(raw) == null) return fallback;
  const m = (raw as string).trim().match(ISO_PREFIX)!;
  return `${m[3]}/${m[2]}/${m[1]}`;
}
