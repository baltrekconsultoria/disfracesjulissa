/** QA is intentionally unreachable from production builds or remote backends. */
export function comercialQaEnabled(dev: boolean, flag: string | undefined, url: string | undefined): boolean {
  if (!dev || flag !== 'true' || !url) return false;
  try { const parsed=new URL(url); return parsed.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(parsed.hostname) && !parsed.username && !parsed.password; } catch { return false; }
}
export const mostrarComercialQa = comercialQaEnabled(import.meta.env.DEV, import.meta.env.VITE_COMERCIAL_QA, import.meta.env.VITE_SUPABASE_URL);
