/** The return_url is a short-lived Kommo capability URL, never a general URL. */
export function validatedKommoSalesbotReturnUrl(raw: unknown, subdomain: string): string | null {
  if (typeof raw !== 'string' || !subdomain) return null;
  try {
    const url = new URL(raw);
    const host = `${subdomain}.kommo.com`.toLowerCase();
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== host || url.port || url.username || url.password || url.search || url.hash) return null;
    if (!/^\/api\/v4\/(?:salesbot|marketingbot)\/\d+\/continue\/\d+$/.test(url.pathname)) return null;
    return url.toString();
  } catch { return null; }
}

/** Only the documented continuation payload is sent; callers must not log the URL. */
export type SalesbotContinuation = 'continued' | 'rejected' | 'unknown';

/**
 * A timeout is deliberately `unknown`, not a retryable false.  A POST may have
 * reached Kommo even when its response was lost; retrying a capability URL
 * would be a duplicate continuation.  The caller must record the uncertainty
 * and require reconciliation.
 */
export async function continueKommoSalesbot(returnUrl: string, data: Record<string, string> = { status: 'accepted' }): Promise<SalesbotContinuation> {
  let response: Response;
  const timeout = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(900) : undefined;
  try { response = await fetch(returnUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ data }), signal: timeout }); }
  catch { return 'unknown'; }
  if (response.status === 202 || response.ok) return 'continued';
  if (response.status >= 400 && response.status < 500) return 'rejected';
  return 'unknown';
}
