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
export async function continueKommoSalesbot(returnUrl: string): Promise<boolean> {
  const response = await fetch(returnUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ data: { status: 'accepted' } }),
  });
  return response.status === 202 || response.ok;
}
