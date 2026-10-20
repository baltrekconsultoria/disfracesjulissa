/** Persistent exclusion across Edge workers, reusing the service-only config key store.
 * No expiring lease: a crashed/uncertain worker cannot be superseded during a remote POST.
 * Stale claims require explicit operator reconciliation, never automatic rescue.
 */
export async function withCrmClaim<T>(db: any, clienteId: string | null, contrato: string, run: (markRemoteEffect: () => void) => Promise<T>, recover?: () => Promise<T>): Promise<T> {
  if (!clienteId) throw new Error('Cliente requerido para resolver identidad CRM.');
  const value = JSON.stringify({ owner: crypto.randomUUID(), contrato, started_at: new Date().toISOString() });
  const keys = [`crm_claim:cliente:${clienteId}`, `crm_claim:contrato:${contrato}`];
  const acquired: string[] = [];
  let retain = false;
  let remoteEffect = false;
  try {
    for (const key of keys) {
      const { error } = await db.from('app_internal_config').insert({ key, value });
      if (error) {
        if (error.code === '23505' && recover) {
          // Never steal/release an existing claim. Recovery cannot perform any CRM POST.
          for (const ownedKey of acquired.reverse()) {
            const released = await db.from('app_internal_config').delete().eq('key', ownedKey).eq('value', value);
            if (released.error) throw new Error('No se pudo liberar la protección parcial CRM.');
          }
          acquired.length = 0;
          return await recover();
        }
        throw Object.assign(new Error('Resolución CRM ocupada o pendiente de revisión. No se creará otro Contacto ni Lead.'), { retryable: true });
      }
      acquired.push(key);
    }
    return await run(() => { remoteEffect = true; });
  } catch (error) {
    const failure = error as { uncertain?: boolean; status?: number };
    const deterministicRejection = typeof failure?.status === 'number' && failure.status >= 400 && failure.status < 500;
    retain = Boolean(failure?.uncertain) || (remoteEffect && !deterministicRejection);
    throw error;
  } finally {
    if (!retain) {
      for (const key of acquired.reverse()) {
        const { error } = await db.from('app_internal_config').delete().eq('key', key).eq('value', value);
        if (error) console.error('CRM claim pendiente de revisión; liberación no confirmada.');
      }
    }
  }
}