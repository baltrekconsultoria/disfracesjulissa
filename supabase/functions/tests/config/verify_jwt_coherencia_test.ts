// Coherencia estática entre `verify_jwt` (supabase/config.toml) y la autenticación en código.
// Una función programada con credencial administrada (no JWT) DEBE tener verify_jwt=false y
// autenticarse en el handler antes de cualquier efecto (incidencia 000911: la pasarela devolvía
// 401 "Invalid JWT" a toda ejecución de kommo-process-devoluciones).
// Solo lee archivos del repositorio; no usa red ni credenciales.
const root = new URL('../../../', import.meta.url);
const read = (rel: string) => Deno.readTextFileSync(new URL(rel, root));
const eq = (actual: unknown, expected: unknown, what: string) => {
  if (!Object.is(actual, expected)) throw new Error(`${what}: esperado ${String(expected)}, obtenido ${String(actual)}`);
};
const test = (name: string, fn: () => void) => Deno.test({ name, fn });

function verifyJwtByFunction(): Map<string, boolean> {
  const out = new Map<string, boolean>(); let current: string | null = null;
  for (const raw of read('config.toml').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const section = /^\[functions\.([A-Za-z0-9_-]+)\]$/.exec(line);
    if (section) { current = section[1]; continue; }
    const flag = /^verify_jwt\s*=\s*(true|false)$/.exec(line);
    if (flag && current) out.set(current, flag[1] === 'true');
    else if (line.startsWith('[')) current = null;
  }
  return out;
}
const AUTH_MARKERS = /authenticateCronRequest\(|cronAutorizado\(|authorize\(|authorizeAdmin|isAdminRequest\(|auth\.getUser\(|getUser\(/;
// Públicas o webhooks por diseño: su control es de otra naturaleza (token en URL, firma, etc.).
const PUBLICAS_POR_DISENO = new Set(['contrato-publico', 'kommo-inbound']);
// Funciones que una tarea programada invoca con credencial que no es un JWT.
const PROGRAMADAS = ['kommo-process-devoluciones', 'kommo-cumpleanos-auto', 'kommo-retry-queue', 'kommo-campana-ejecutar'];
const sourceOf = (fn: string) => read(`functions/${fn}/index.ts`);

test('config.toml: toda función programada con credencial administrada tiene verify_jwt=false', () => {
  const cfg = verifyJwtByFunction();
  for (const fn of PROGRAMADAS) eq(cfg.get(fn), false, `verify_jwt de ${fn}`);
});

test('config.toml: toda función con verify_jwt=false se autentica en código (salvo públicas por diseño)', () => {
  const sinControl: string[] = [];
  for (const [fn, jwt] of verifyJwtByFunction()) {
    if (jwt || PUBLICAS_POR_DISENO.has(fn)) continue;
    if (!AUTH_MARKERS.test(sourceOf(fn))) sinControl.push(fn);
  }
  eq(sinControl.join(',') || 'ninguna', 'ninguna', 'funciones sin verify_jwt y sin autenticación en código');
});

test('kommo-process-devoluciones: autentica antes de leer el cuerpo, la configuración o tocar la cola', () => {
  const src = sourceOf('kommo-process-devoluciones');
  const handler = src.slice(src.indexOf('export async function handleKommoProcessDevoluciones'));
  const at = (needle: string) => { const i = handler.indexOf(needle); if (i < 0) throw new Error(`no encontrado en el handler: ${needle}`); return i; };
  const cron = at('authenticateCronRequest(req)'), legacy = at('cronAutorizado('), user = at("authorize(req, 'alquileres', 'write')");
  const rejection = at('if (!auth.ok || !auth.admin) return json(auth.status');
  const body = at('req.text()'), config = at("from('app_internal_config')"), process = at('processOne(admin');
  for (const [name, pos] of [['cron', cron], ['token heredado', legacy], ['sesión de usuario', user]] as const) {
    eq(pos < rejection, true, `${name} se evalúa antes del rechazo`);
  }
  eq(rejection < body && body < config && config < process, true, 'orden: rechazo → cuerpo → configuración → procesamiento');
});

test('kommo-process-devoluciones: la credencial administrada solo se acepta tras comparar con LOVABLE_CRON_SECRET', () => {
  const auth = read('functions/_shared/cron-auth.ts');
  eq(/timingSafeEqual\(/.test(auth), true, 'comparación en tiempo constante');
  eq(/if \(!currentSecret\)[\s\S]*?status: 500/.test(auth), true, 'secreto ausente falla cerrado');
  eq(/return null\s*\}\s*$/.test(auth.trim()), true, 'solo devuelve null tras las comprobaciones');
});

test('ninguna función con verify_jwt=true es invocada por tarea programada sin JWT (guardia de regresión)', () => {
  const cfg = verifyJwtByFunction();
  for (const fn of PROGRAMADAS) eq(cfg.get(fn) === true, false, `${fn} no puede volver a verify_jwt=true`);
});
