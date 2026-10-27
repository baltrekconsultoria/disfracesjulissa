// Continuous inbound control. Pure policy; no environment-secret authorization.
import { MAX_INTENTOS_INBOUND } from './inbound.ts';

export const CLAVE_AUTOMATICO = 'kommo_automatico_inbound';
export const CLAVE_WORKER = 'kommo_automatico_inbound_worker';
export const CLAVE_ULTIMA = 'kommo_automatico_inbound_ultima';
export const PIPELINE_AUTOMATICO = 12309759;
export const ETAPA_AUTOMATICA = 110350100;
export type ControlAutomatico = { activo: false; motivo: string } | {
  activo: true; inicioAt: string; limite: number; autorizacion: string; leadsQA: number[] | null;
};

export function parseAutomatico(raw: unknown, now = new Date()): ControlAutomatico {
  try {
    const row = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!row || row.habilitado !== true) return { activo: false, motivo: 'apagado' };
    const inicio = typeof row.inicio_at === 'string' && /T.*(Z|[+-]\d\d:\d\d)$/.test(row.inicio_at) ? Date.parse(row.inicio_at) : NaN;
    if (!Number.isFinite(inicio) || inicio > now.getTime()
      || row.pipeline_id !== PIPELINE_AUTOMATICO || row.status_id !== ETAPA_AUTOMATICA
      || !Number.isInteger(row.limite) || row.limite < 1 || row.limite > 20
      || typeof row.autorizacion_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(row.autorizacion_id)
      || (row.leads_qa != null && (!Array.isArray(row.leads_qa) || !row.leads_qa.length
        || !row.leads_qa.every((id: unknown) => Number.isSafeInteger(id) && Number(id) > 0)))) {
      return { activo: false, motivo: 'configuracion_invalida' };
    }
    return { activo: true, inicioAt: new Date(inicio).toISOString(), limite: row.limite,
      autorizacion: row.autorizacion_id, leadsQA: row.leads_qa ?? null };
  } catch { return { activo: false, motivo: 'configuracion_invalida' }; }
}

export interface EventoAutomatico {
  id: string; kommo_lead_id: number; created_at: string; pipeline_id: number | null;
  status_id: number | null; estado: string; intentos: number; reintentable: boolean;
  proximo_intento_at?: string | null;
}
export function elegibleAutomatico(c: ControlAutomatico, e: EventoAutomatico, now = new Date()): boolean {
  return c.activo && Number.isFinite(Date.parse(e.created_at)) && Date.parse(e.created_at) > Date.parse(c.inicioAt)
    && e.pipeline_id === PIPELINE_AUTOMATICO && e.status_id === ETAPA_AUTOMATICA
    && (!c.leadsQA || c.leadsQA.includes(e.kommo_lead_id))
    && ['pendiente', 'error'].includes(e.estado) && e.reintentable === true
    && Number.isInteger(e.intentos) && e.intentos >= 0 && e.intentos < MAX_INTENTOS_INBOUND
    && (!e.proximo_intento_at || Date.parse(e.proximo_intento_at) <= now.getTime());
}

// Non-expiring lock: crash => explicit reconciliation, never race a late worker.
// A singleton serializes all automatic identities, including equal phone/different contacts.
export async function withAutomaticWorker<T>(
  db: any,
  run: (guard: () => Promise<void>, retainLock: () => void) => Promise<T>,
): Promise<T> {
  const value = JSON.stringify({ owner: crypto.randomUUID(), acquired_at: new Date().toISOString() });
  const { error } = await db.from('app_internal_config').insert({ key: CLAVE_WORKER, value });
  if (error) throw new Error(error.code === '23505' ? 'INBOUND_WORKER_BUSY' : 'INBOUND_CONTROL_READ_FAILED');
  const guard = async () => {
    const r = await db.from('app_internal_config').select('value').eq('key', CLAVE_WORKER).maybeSingle();
    if (r.error || r.data?.value !== value) throw new Error('INBOUND_STALE_WORKER');
  };
  // Un checkpoint de evento incierto debe dejar el singleton retenido:
  // liberar el lock permitiria un worker tardio/segundo worker sin fencing SQL.
  let retained = false;
  const retainLock = () => { retained = true; };
  try { return await run(guard, retainLock); }
  finally {
    if (retained) {
      console.error(JSON.stringify({ evt: 'inbound_lock_retained_for_reconciliation' }));
    } else {
      const r = await db.from('app_internal_config').delete().eq('key', CLAVE_WORKER).eq('value', value);
      if (r.error) console.error(JSON.stringify({ evt: 'inbound_lock_release_failed' }));
    }
  }
}

export async function cronAutorizado(db: any, token: string): Promise<boolean> {
  if (!token) return false;
  const r = await db.from('app_internal_config').select('value').eq('key', 'kommo_cron_token').maybeSingle();
  const expected = r.data?.value;
  if (r.error || typeof expected !== 'string' || !expected || expected.length !== token.length) return false;
  let different = 0;
  for (let i = 0; i < token.length; i++) different |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  return different === 0;
}