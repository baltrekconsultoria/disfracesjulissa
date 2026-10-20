/**
 * Identidad del bundle desplegado. `scripts/stamp-build.mjs` reescribe estos valores con el
 * commit Git y la hora antes de cada despliegue; sin sellar quedan como 'unstamped'.
 * No contiene secretos.
 */
export const BUILD_INFO = {
  commit: 'unstamped',
  built_at: 'unstamped',
} as const;

let logged = false;
/** Registro de arranque (una vez por instancia) para relacionar logs ↔ commit. */
export function logBoot(fn: string): typeof BUILD_INFO & { fn: string } {
  const info = { ...BUILD_INFO, fn };
  if (!logged) {
    logged = true;
    try { console.log(JSON.stringify({ evt: 'boot', ...info })); } catch { /* noop */ }
  }
  return info;
}
