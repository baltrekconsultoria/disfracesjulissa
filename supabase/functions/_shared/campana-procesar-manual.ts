// Comercial V5 — procesamiento manual de UN destinatario autorizado (QA). Sin cron.
// Orden: admin → alcance QA privado (campaña + contacto + vigencia) → audiencia exacta → reclamar 1
//        → confirmar_antes_de_envio_v5 → Salesbot → registrar_resultado_v5.
// Concurrencia y reintentos: reclamar usa SKIP LOCKED y una fila aceptada/incierta nunca vuelve a reclamarse.
import type { Clasificacion, Destinatario } from './campana-kommo.ts';

export type AlcanceQA = { campana_id: string; kommo_contact_id: number; expira_at: string };
export type FilaAudiencia = { kommo_contact_id: number | null; estado: string };

/** Interpreta app_internal_config 'campanas_qa_alcance'. Ausente, inválido o vencido ⇒ null (cerrado). */
export function interpretarAlcanceQA(raw: string | null | undefined, ahora = new Date()): AlcanceQA | null {
  if (!raw) return null;
  let v: unknown; try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o).sort().join(',');
  if (keys !== 'campana_id,expira_at,kommo_contact_id') return null;
  if (typeof o.campana_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(o.campana_id)) return null;
  if (typeof o.kommo_contact_id !== 'number' || !Number.isSafeInteger(o.kommo_contact_id) || o.kommo_contact_id <= 0) return null;
  if (typeof o.expira_at !== 'string') return null;
  const exp = Date.parse(o.expira_at);
  if (!Number.isFinite(exp) || exp <= ahora.getTime() || exp - ahora.getTime() > 48 * 3600_000) return null;
  return { campana_id: o.campana_id.toLowerCase(), kommo_contact_id: o.kommo_contact_id, expira_at: o.expira_at };
}

export type DepsManual = {
  esAdmin: () => Promise<boolean>;
  alcanceQA: () => Promise<AlcanceQA | null>;
  audiencia: (campana: string) => Promise<FilaAudiencia[]>; // revisión vigente, todas las filas
  reclamar: (campana: string, limite: 1) => Promise<Destinatario[]>;
  confirmar: (d: Destinatario) => Promise<boolean>;
  lanzar: (d: Destinatario) => Promise<Clasificacion>;
  registrar: (d: Destinatario, c: Clasificacion) => Promise<void>;
  liberar: (d: Destinatario, motivo: string) => Promise<void>;
};
export type ResultadoManual = { codigo: string; estado?: Clasificacion['estado'] };

export async function procesarUnoManual(campana: string, contactoEsperado: number, deps: DepsManual): Promise<ResultadoManual> {
  if (!(await deps.esAdmin())) return { codigo: 'NO_ADMIN' };
  const alcance = await deps.alcanceQA().catch(() => null);
  if (!alcance || alcance.campana_id !== campana.toLowerCase() || alcance.kommo_contact_id !== contactoEsperado) return { codigo: 'QA_NO_AUTORIZADO' };
  const filas = await deps.audiencia(campana).catch(() => null);
  if (!filas) return { codigo: 'AUDIENCIA_ILEGIBLE' };
  const activas = filas.filter((f) => f.estado !== 'excluido');
  // La campaña QA debe tener exactamente un destinatario no excluido y debe ser el contacto autorizado.
  if (activas.length !== 1 || Number(activas[0].kommo_contact_id) !== contactoEsperado) return { codigo: 'AUDIENCIA_NO_EXCLUSIVA' };
  if (activas[0].estado !== 'pendiente') return { codigo: 'YA_PROCESADO' };
  const reclamados = await deps.reclamar(campana, 1);
  if (reclamados.length === 0) return { codigo: 'SIN_DESTINATARIO' };
  if (reclamados.length !== 1 || Number(reclamados[0].kommo_contact_id) !== contactoEsperado) {
    for (const r of reclamados) await deps.liberar(r, 'FUERA_DE_QA');
    return { codigo: 'DESTINATARIO_FUERA_DE_QA' };
  }
  const d = reclamados[0];
  if (!(await deps.confirmar(d))) return { codigo: 'BLOQUEADO_ANTES_DE_ENVIO' };
  const c = await deps.lanzar(d);
  await deps.registrar(d, c);
  return { codigo: c.codigo, estado: c.estado };
}
