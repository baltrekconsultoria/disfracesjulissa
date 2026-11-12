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
