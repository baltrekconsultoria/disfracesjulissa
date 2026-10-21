/**
 * Modelo de error estructurado de la integración Kommo.
 * El código es la fuente de decisión; el mensaje humano solo se muestra.
 * Nunca decidir comparando textos de ultimo_error.
 */
export const ERROR_CODES = [
  'API_TEMPORARY',
  'API_INVALID_RESPONSE',
  'IDENTITY_CONFLICT',
  'MULTIPLE_LEADS',
  'REMOTE_CREATION_UNCERTAIN',
  'CONTRACT_REFERENCE_CONFLICT',
  'CLAIM_BUSY',
  'STALE_WORKER',
  'MANUAL_REVIEW',
  'CONTRACT_ANNULLED',
  'CONTRACT_STATE_MIXED',
  'SEND_EXCLUDED',
] as const;
export type ErrorCode = typeof ERROR_CODES[number];

/** Crea (o etiqueta) un error con código estructurado conservando el mensaje humano. */
export function crmError(code: ErrorCode, message: string, retryable = false, extra: Record<string, unknown> = {}): Error {
  return Object.assign(new Error(message), { code, retryable, ...extra });
}

export function withCode<T>(error: T, code: ErrorCode): T {
  if (error && typeof error === 'object') Object.assign(error as object, { code });
  return error;
}

/** Deriva el código a partir de propiedades estructuradas, nunca del texto. */
export function codigoError(e: unknown): ErrorCode {
  const err = (e ?? {}) as { code?: unknown; uncertain?: boolean; kind?: string; status?: number; retryable?: boolean };
  if (typeof err.code === 'string' && (ERROR_CODES as readonly string[]).includes(err.code)) return err.code as ErrorCode;
  if (err.uncertain) return 'REMOTE_CREATION_UNCERTAIN';
  if (err.kind === 'invalid_response') return 'API_INVALID_RESPONSE';
  if (err.kind === 'timeout' || err.kind === 'network') return 'API_TEMPORARY';
  const status = Number(err.status ?? 0);
  if (status === 429 || status >= 500) return 'API_TEMPORARY';
  return 'MANUAL_REVIEW';
}

/** Códigos que nunca deben reintentarse automáticamente. */
export function bloqueaReintento(code: ErrorCode): boolean {
  return code !== 'API_TEMPORARY' && code !== 'API_INVALID_RESPONSE' && code !== 'CLAIM_BUSY';
}
