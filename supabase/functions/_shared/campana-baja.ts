// Comercial V5 — clasificación de respuestas «BAJA». Solo revoca; nunca otorga consentimiento.
export type ClaseRespuesta = 'baja' | 'revision' | 'otro';
const PALABRAS_BAJA = new Set(['BAJA', 'DAR DE BAJA', 'DARME DE BAJA', 'STOP', 'NO MAS', 'NO MAS MENSAJES', 'NO ENVIAR MAS']);

function normalizar(t: string): string {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** «baja» = solicitud inequívoca (revoca); «revision» = menciona BAJA en otra frase (lo decide un administrador). */
export function clasificarRespuestaBaja(texto: string | null | undefined): ClaseRespuesta {
  if (typeof texto !== 'string') return 'otro';
  const n = normalizar(texto);
  if (!n) return 'otro';
  if (PALABRAS_BAJA.has(n)) return 'baja';
  if (/\bBAJA\b/.test(n)) return 'revision';
  return 'otro';
}
