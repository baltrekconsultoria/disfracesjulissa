/**
 * Identidad estática del release desplegado. Se escribe en el repositorio (scripts/stamp-build.mjs)
 * y viaja dentro del bundle: no depende de que el despliegue ejecute ningún script.
 * `commit` = commit Git de origen del código sellado. No contiene secretos.
 */
export const BUILD_INFO = {
  release: 'rc-2e-7e2c7c3abb4c-20261023T164939Z',
  commit: '7e2c7c3abb4c',
  built_at: '2026-10-23T16:49:39Z',
} as const;

let logged = false;
/** Registro de arranque (una vez por instancia) para relacionar logs ↔ release. */
export function logBoot(fn: string): typeof BUILD_INFO & { fn: string } {
  const info = { ...BUILD_INFO, fn };
  if (!logged) {
    logged = true;
    try { console.log(JSON.stringify({ evt: 'boot', ...info })); } catch { /* noop */ }
  }
  return info;
}

/** GET ?diagnostic=1 → solo metadata de build. */
export function isDiagnostic(req: Request): boolean {
  if (req.method !== 'GET') return false;
  try { return new URL(req.url).searchParams.get('diagnostic') === '1'; } catch { return false; }
}

/**
 * Respuesta diagnóstica: exige usuario admin (validado por `authorizeAdmin`), no toca tablas
 * de negocio ni Kommo, no revela secretos.
 */
export async function diagnosticResponse(
  req: Request,
  info: Record<string, string>,
  headers: Record<string, string>,
  authorizeAdmin: (req: Request) => Promise<boolean>,
): Promise<Response> {
  const h = { ...headers, 'Content-Type': 'application/json' };
  if (!(await authorizeAdmin(req))) {
    return new Response(JSON.stringify({ error: 'No autorizado.' }), { status: 403, headers: h });
  }
  return new Response(JSON.stringify({ diagnostic: true, build: info }), { status: 200, headers: h });
}
