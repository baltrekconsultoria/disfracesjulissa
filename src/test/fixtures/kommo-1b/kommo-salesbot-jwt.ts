/** Verification for the JWT that Kommo sends to a Salesbot widget_request URL.
 * The token is supplied in the JSON body by Kommo; no secret belongs in a URL.
 */
function base64UrlBytes(part: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(part)) return null;
  try {
    const text = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
    return Uint8Array.from(text, (c) => c.charCodeAt(0));
  } catch { return null; }
}

function decodeJson(part: string): Record<string, unknown> | null {
  const bytes = base64UrlBytes(part);
  if (!bytes) return null;
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
}

export type SalesbotJwtClaims = { account_id: number; subdomain: string; entity_type: string; entity_id: number; client_uid: string; exp?: number; iat?: number };

function canonicalKommoId(value: unknown): boolean {
  return (typeof value === 'number' || (typeof value === 'string' && /^[1-9]\d*$/.test(value) && String(Number(value)) === value))
    && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

/** Only HS256 is accepted because Kommo signs widget_request JWTs with the integration secret. */
export async function verifyKommoSalesbotJwt(
  token: unknown,
  secret: string,
  expected: Pick<SalesbotJwtClaims, 'account_id' | 'subdomain' | 'entity_type' | 'entity_id' | 'client_uid'>,
  nowSeconds = Math.floor(Date.now() / 1000),
  { strictClaims = false }: { strictClaims?: boolean } = {},
): Promise<SalesbotJwtClaims | null> {
  if (typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const header = decodeJson(parts[0]); const payload = decodeJson(parts[1]); const signature = base64UrlBytes(parts[2]);
  // RFC 7519 makes typ optional; Kommo documents the signed claims, not typ.
  if (!header || !payload || !signature || header.alg !== 'HS256' || (header.typ != null && header.typ !== 'JWT')) return null;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('HMAC', key, signature, new TextEncoder().encode(`${parts[0]}.${parts[1]}`))) return null;
  if (strictClaims) {
    if (!canonicalKommoId(payload.account_id) || !canonicalKommoId(payload.entity_id)) return null;
    if (typeof payload.subdomain !== 'string' || typeof payload.entity_type !== 'string' || typeof payload.client_uid !== 'string') return null;
    for (const name of ['exp', 'iat', 'nbf']) {
      const value = payload[name];
      if (name in payload && (typeof value !== 'number' || !Number.isSafeInteger(value))) return null;
    }
    if (typeof payload.nbf === 'number' && payload.nbf > nowSeconds + 30) return null;
  }
  const claims: SalesbotJwtClaims = { account_id: Number(payload.account_id), subdomain: String(payload.subdomain ?? ''), entity_type: String(payload.entity_type ?? ''), entity_id: Number(payload.entity_id), client_uid: String(payload.client_uid ?? ''), ...(typeof payload.exp === 'number' ? { exp: payload.exp } : {}), ...(typeof payload.iat === 'number' ? { iat: payload.iat } : {}) };
  if (!Number.isSafeInteger(claims.account_id) || !Number.isSafeInteger(claims.entity_id)) return null;
  if (claims.exp != null && claims.exp < nowSeconds - 30) return null;
  if (claims.iat != null && claims.iat > nowSeconds + 30) return null;
  return claims.account_id === expected.account_id && claims.subdomain === expected.subdomain && claims.entity_type === expected.entity_type && claims.entity_id === expected.entity_id && claims.client_uid === expected.client_uid ? claims : null;
}
