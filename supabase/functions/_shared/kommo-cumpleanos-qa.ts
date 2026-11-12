/** Parse a deliberately narrow QA-only Lead allowlist. */
export function qaLeadAllowlist(raw: string | undefined): Set<number> {
  return new Set((raw ?? '').split(',').map(x => Number(x.trim())).filter(x => Number.isSafeInteger(x) && x > 0));
}

export function qaPrepareAllowed(enabled: string | undefined, leads: Set<number>, leadId: number): boolean {
  return enabled === 'true' && leads.has(leadId);
}

export async function tokenFingerprint(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Small persistence boundary used by the isolated QA endpoint.  Keeping it
 * separate makes the protocol testable without a Supabase project, while the
 * database remains the authority for the unique-open-attempt constraint.
 */
export type QaAttemptState = 'abierto' | 'continuacion_rechazada' | 'continuacion_incierta';
export type QaAttemptInsert = 'inserted' | 'duplicate' | 'failed';

export type QaAttemptStore = {
  insert(input: { id: string; leadId: number; fingerprint: string }): Promise<QaAttemptInsert>;
  markContinuation(input: { id: string; state: QaAttemptState; continuedAt: string | null; errorCode: string | null }): Promise<void>;
};

export type QaContinuation = 'continued' | 'rejected' | 'unknown';

export async function prepareQaAttempt(
  input: { id: string; leadId: number; fingerprint: string },
  store: QaAttemptStore,
  continueBot: (attemptId: string) => Promise<QaContinuation>,
  now: () => string = () => new Date().toISOString(),
): Promise<'prepared' | 'duplicate_or_open' | 'persist_failed' | 'continuation_uncertain'> {
  const inserted = await store.insert(input);
  if (inserted === 'duplicate') return 'duplicate_or_open';
  if (inserted !== 'inserted') return 'persist_failed';

  // A continuation capability is single-use.  Unknown is deliberately not retried.
  const continuation = await continueBot(input.id).catch(() => 'unknown' as const);
  const state: QaAttemptState = continuation === 'continued'
    ? 'abierto'
    : continuation === 'rejected'
      ? 'continuacion_rechazada'
      : 'continuacion_incierta';
  await store.markContinuation({
    id: input.id,
    state,
    continuedAt: continuation === 'continued' ? now() : null,
    errorCode: continuation === 'continued' ? null : `CONTINUATION_${continuation.toUpperCase()}`,
  });
  return continuation === 'continued' ? 'prepared' : 'continuation_uncertain';
}
