import { crmError } from './error-codes.ts';

/**
 * Exclusión persistente entre workers sobre app_internal_config (solo servicio).
 *
 * Valor de cada clave: { owner, generation, contrato, acquired_at, expires_at, phase }.
 *  - phase 'pre_remote': aún no se intentó ningún POST remoto. Si expira (crash previo al POST)
 *    otro worker puede tomarla con compare-and-set sobre el valor exacto (fencing por generación).
 *  - phase 'remote_attempted': ya pudo existir efecto remoto. NUNCA expira: requiere
 *    reconciliación explícita del operador, nunca rescate automático.
 * Liberación solo por compare-and-delete del valor propio vigente.
 */
export const CRM_CLAIM_TTL_MS = 10 * 60_000;

export interface ClaimValue {
  owner: string; generation: number; contrato: string;
  acquired_at: string; expires_at: string; phase: 'pre_remote' | 'remote_attempted';
}

export function parseClaim(raw: unknown): ClaimValue | null {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : null;
    return v && typeof v.owner === 'string' ? { generation: 0, phase: 'remote_attempted', expires_at: '', ...v } : null;
  } catch { return null; }
}

/** Un claim heredado sin expiración o con efecto remoto posible nunca es tomable. */
export function claimTomable(v: ClaimValue | null, now = Date.now()): boolean {
  if (!v || v.phase !== 'pre_remote' || !v.expires_at) return false;
  const exp = Date.parse(v.expires_at);
  return Number.isFinite(exp) && exp <= now;
}

type MarkRemote = () => Promise<void>;

export async function withCrmClaim<T>(
  db: any, clienteId: string | null, contrato: string,
  run: (markRemoteEffect: MarkRemote) => Promise<T>, recover?: () => Promise<T>,
): Promise<T> {
  if (!clienteId) throw new Error('Cliente requerido para resolver identidad CRM.');
  const owner = crypto.randomUUID();
  const now = new Date();
  const keys = [`crm_claim:cliente:${clienteId}`, `crm_claim:contrato:${contrato}`];
  const acquired = new Map<string, string>();
  let retain = false;
  let remoteEffect = false;

  const build = (generation: number, phase: ClaimValue['phase']) => JSON.stringify({
    owner, generation, contrato, acquired_at: now.toISOString(),
    expires_at: new Date(now.getTime() + CRM_CLAIM_TTL_MS).toISOString(), phase,
  } satisfies ClaimValue);

  const releaseAll = async () => {
    for (const [key, value] of [...acquired].reverse()) {
      const { error } = await db.from('app_internal_config').delete().eq('key', key).eq('value', value);
      if (error) console.error('CRM claim pendiente de revisión; liberación no confirmada.');
    }
    acquired.clear();
  };

  /** Toma una clave expirada pre-remota con CAS sobre el valor exacto observado. */
  const takeover = async (key: string): Promise<boolean> => {
    let current: any;
    try {
      current = await db.from('app_internal_config').select('value').eq('key', key).maybeSingle();
    } catch { return false; }
    const parsed = parseClaim(current?.data?.value);
    if (!claimTomable(parsed)) return false;
    const value = build((parsed?.generation ?? 0) + 1, 'pre_remote');
    const { data, error } = await db.from('app_internal_config')
      .update({ value }).eq('key', key).eq('value', current.data.value).select('key').maybeSingle();
    if (error || !data) return false;
    acquired.set(key, value);
    return true;
  };

  const markRemoteEffect: MarkRemote = async () => {
    remoteEffect = true;
    // Fencing: antes de cualquier POST remoto, cada clave debe seguir siendo nuestra.
    for (const [key, value] of [...acquired]) {
      const parsed = parseClaim(value)!;
      if (parsed.phase === 'remote_attempted') continue;
      const next = JSON.stringify({ ...parsed, phase: 'remote_attempted' });
      const { data, error } = await db.from('app_internal_config')
        .update({ value: next }).eq('key', key).eq('value', value).select('key').maybeSingle();
      if (error || !data) {
        remoteEffect = false;
        throw crmError('STALE_WORKER', 'Otro proceso tomó la resolución CRM. No se creará Contacto ni Lead.', false);
      }
      acquired.set(key, next);
    }
  };

  try {
    for (const key of keys) {
      const value = build(1, 'pre_remote');
      const { error } = await db.from('app_internal_config').insert({ key, value });
      if (!error) { acquired.set(key, value); continue; }
      if (error.code === '23505' && await takeover(key)) continue;
      if (error.code === '23505' && recover) {
        // Nunca se roba ni libera un claim ajeno. La recuperación no puede hacer POST.
        await releaseAll();
        return await recover();
      }
      throw crmError('CLAIM_BUSY', 'Resolución CRM ocupada o pendiente de revisión. No se creará otro Contacto ni Lead.', true);
    }
    return await run(markRemoteEffect);
  } catch (error) {
    const failure = error as { uncertain?: boolean; status?: number; code?: string };
    const deterministicRejection = typeof failure?.status === 'number' && failure.status >= 400 && failure.status < 500;
    retain = Boolean(failure?.uncertain) || (remoteEffect && !deterministicRejection);
    throw error;
  } finally {
    if (!retain) await releaseAll();
  }
}
