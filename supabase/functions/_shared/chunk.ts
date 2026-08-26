// Cálculo puro del tamaño de parte para la subida al Drive de Kommo.
// Sin dependencias de Deno/Supabase: testeable de forma aislada.

/** Límite duro documentado por Kommo para cada parte (512 KiB). */
export const DRIVE_HARD_LIMIT = 524288;

/**
 * Margen reservado para el sobre `multipart/form-data` (boundary, cabeceras de parte
 * y cierre). El payload viaja dentro del multipart, así que el cuerpo real siempre
 * pesa más que el chunk: sin margen, un chunk de exactamente 512 KiB provoca
 * `409 part too big`.
 */
export const MULTIPART_OVERHEAD_MARGIN = 32768; // 32 KiB

/** Tamaño de parte conservador por defecto: 480 KiB. */
export const DRIVE_SAFE_PART = DRIVE_HARD_LIMIT - MULTIPART_OVERHEAD_MARGIN; // 491520

/**
 * Devuelve el tamaño de parte a usar: nunca mayor que el límite reportado por la
 * sesión, nunca mayor que el límite duro, y siempre con el margen de overhead
 * descontado del límite aplicable.
 */
export function safePartSize(sessionMaxPart?: number | null, desired?: number | null): number {
  const candidatos = [DRIVE_HARD_LIMIT, DRIVE_SAFE_PART];
  const limiteSesion = Number(sessionMaxPart);
  if (Number.isFinite(limiteSesion) && limiteSesion > 0) {
    candidatos.push(limiteSesion, limiteSesion - MULTIPART_OVERHEAD_MARGIN);
  }
  const deseado = Number(desired);
  if (Number.isFinite(deseado) && deseado > 0) {
    candidatos.push(deseado, deseado - MULTIPART_OVERHEAD_MARGIN);
  }
  const size = Math.min(...candidatos);
  // Nunca 0 o negativo: si el límite reportado fuese diminuto, se usa la mitad de ese límite.
  if (size >= 1) return Math.floor(size);
  const minimo = Math.min(
    ...[limiteSesion, deseado, DRIVE_HARD_LIMIT].filter((n) => Number.isFinite(n) && n > 0),
  );
  return Math.max(1, Math.floor(minimo / 2));
}

/** Extrae el límite real de parte cuando Kommo responde 409 "part limit is: N". */
export function partLimitFromMessage(message: string): number | null {
  const m = /part limit is:\s*(\d+)/i.exec(message);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Tamaño de parte para la subida BINARIA directa (sin envelope multipart):
 * se respeta exactamente `max_part_size` de la sesión, acotado al límite duro.
 * No se aplica margen porque el cuerpo enviado es el chunk crudo.
 */
export function binaryPartSize(sessionMaxPart?: number | null, desired?: number | null): number {
  const candidatos = [DRIVE_HARD_LIMIT];
  for (const v of [sessionMaxPart, desired]) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) candidatos.push(n);
  }
  return Math.max(1, Math.floor(Math.min(...candidatos)));
}
