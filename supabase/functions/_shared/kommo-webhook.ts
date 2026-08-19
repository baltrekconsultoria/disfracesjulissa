// Utilidad PURA para interpretar el webhook oficial de Kommo.
// Sin Deno, sin Supabase, sin red: 100% testeable.
//
// Kommo envía `application/x-www-form-urlencoded` con claves del tipo:
//   leads[status][0][id]=123
//   leads[status][0][status_id]=96344683
//   leads[status][0][old_status_id]=110350100
//   leads[status][0][pipeline_id]=12309759
//   leads[status][0][last_modified]=1755600000
//   account[id]=31234567
//
// Solo se confía en identificadores; los custom fields del webhook se ignoran
// (la fuente de verdad es la API de Kommo consultada más tarde).

export interface KommoStatusEvent {
  leadId: number;
  statusId: number | null;
  oldStatusId: number | null;
  pipelineId: number | null;
  lastModified: number | null;
  accountId: number | null;
  dedupeKey: string;
}

export type KommoPairs =
  | URLSearchParams
  | Iterable<[string, string | File | unknown]>
  | Record<string, unknown>;

/** Normaliza cualquier fuente de pares clave/valor a un mapa plano de strings. */
export function toPairMap(input: KommoPairs): Map<string, string> {
  const map = new Map<string, string>();
  const push = (k: string, v: unknown) => {
    if (typeof v === 'string') map.set(k, v);
    else if (typeof v === 'number' || typeof v === 'boolean') map.set(k, String(v));
  };
  if (typeof (input as any)?.[Symbol.iterator] === 'function') {
    for (const entry of input as Iterable<[string, unknown]>) {
      if (Array.isArray(entry) && entry.length >= 2) push(String(entry[0]), entry[1]);
    }
  } else if (input && typeof input === 'object') {
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) push(k, v);
  }
  return map;
}

function toNumber(raw: string | undefined): number | null {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Clave determinista de deduplicación por cuenta + lead + etapa + timestamp. */
export function buildDedupeKey(parts: {
  accountId: number | null;
  leadId: number;
  statusId: number | null;
  lastModified: number | null;
}): string {
  return [
    parts.accountId ?? 'na',
    parts.leadId,
    parts.statusId ?? 'na',
    parts.lastModified ?? 'na',
  ].join(':');
}

const STATUS_RE = /^leads\[status\]\[(\d+)\]\[([a-z_]+)\]$/;

/**
 * Extrae los eventos `leads[status][N][...]` presentes en el payload.
 * Cualquier otro evento (add/update/contacts/tasks) se ignora silenciosamente.
 */
export function parseKommoWebhook(input: KommoPairs): KommoStatusEvent[] {
  const map = toPairMap(input);
  const accountId = toNumber(map.get('account[id]') ?? map.get('account_id') ?? undefined);

  const byIndex = new Map<string, Record<string, string>>();
  for (const [key, value] of map) {
    const m = STATUS_RE.exec(key);
    if (!m) continue;
    const [, index, field] = m;
    const bucket = byIndex.get(index) ?? {};
    bucket[field] = value;
    byIndex.set(index, bucket);
  }

  const events: KommoStatusEvent[] = [];
  const indices = [...byIndex.keys()].sort((a, b) => Number(a) - Number(b));
  for (const index of indices) {
    const raw = byIndex.get(index)!;
    const leadId = toNumber(raw.id);
    if (!leadId || leadId <= 0) continue;
    const statusId = toNumber(raw.status_id);
    const lastModified = toNumber(raw.last_modified);
    events.push({
      leadId,
      statusId,
      oldStatusId: toNumber(raw.old_status_id),
      pipelineId: toNumber(raw.pipeline_id),
      lastModified,
      accountId,
      dedupeKey: buildDedupeKey({ accountId, leadId, statusId, lastModified }),
    });
  }
  return events;
}

/** Filtra los eventos por embudo y etapa esperados. Ambos deben coincidir estrictamente;
 *  un pipeline nulo o distinto se rechaza siempre. */
export function filterEvents(
  events: KommoStatusEvent[],
  expected: { pipelineId: number; statusId: number },
): KommoStatusEvent[] {
  return events.filter(
    (e) =>
      e.pipelineId === expected.pipelineId &&
      e.statusId === expected.statusId,
  );
}
