// Elegibilidad de un envío Kommo según el estado REAL del contrato y la exclusión persistente.
// No depende de reintentable=false: se evalúa en el selector del cron y otra vez justo antes
// de reclamar el envío (automático y manual_controlado).
import { crmError } from './error-codes.ts';

export type Elegibilidad =
  | { ok: true }
  | { ok: false; code: 'CONTRACT_ANNULLED' | 'CONTRACT_STATE_MIXED' | 'SEND_EXCLUDED' | 'MANUAL_REVIEW'; motivo: string };

/** Exclusión funcional persistente y genérica: respuesta.no_enviar = { motivo, at, user_id }. */
export function exclusionNoEnviar(respuesta: unknown): string | null {
  const r = (respuesta && typeof respuesta === 'object') ? (respuesta as any) : {};
  const ne = r.no_enviar;
  if (!ne) return null;
  if (ne === true) return 'Excluido de envío por decisión funcional.';
  if (typeof ne === 'object') return String(ne.motivo ?? 'Excluido de envío por decisión funcional.');
  return null;
}

/** Decide según los estados de TODOS los alquileres del contrato. */
export function evaluarEstadosContrato(estados: (string | null | undefined)[]): Elegibilidad {
  if (!estados.length) return { ok: false, code: 'MANUAL_REVIEW', motivo: 'El contrato no tiene alquileres.' };
  const anulados = estados.filter((e) => e === 'anulado').length;
  if (anulados === estados.length) return { ok: false, code: 'CONTRACT_ANNULLED', motivo: 'El contrato está anulado; no se envía.' };
  if (anulados > 0) return { ok: false, code: 'CONTRACT_STATE_MIXED', motivo: 'El contrato tiene alquileres anulados y vigentes; requiere revisión.' };
  return { ok: true };
}

export function evaluarElegibilidad(estados: (string | null | undefined)[], respuesta: unknown): Elegibilidad {
  const excl = exclusionNoEnviar(respuesta);
  if (excl) return { ok: false, code: 'SEND_EXCLUDED', motivo: excl };
  return evaluarEstadosContrato(estados);
}

/** Estados de alquileres por contrato (una sola consulta, fail-closed). */
export async function estadosPorContrato(admin: any, contratos: string[]): Promise<Map<string, string[]>> {
  const mapa = new Map<string, string[]>();
  const unicos = [...new Set(contratos)];
  if (!unicos.length) return mapa;
  const { data, error } = await admin.from('alquileres').select('numero_contrato, estado').in('numero_contrato', unicos);
  if (error) throw crmError('MANUAL_REVIEW', 'No se pudo verificar el estado del contrato.');
  for (const c of unicos) mapa.set(c, []);
  for (const r of data ?? []) mapa.get(r.numero_contrato)?.push(r.estado);
  return mapa;
}

/** Comprobación defensiva justo antes de procesar un envío concreto. */
export async function verificarElegibilidadEnvio(admin: any, envioId: string): Promise<Elegibilidad> {
  const { data, error } = await admin.from('kommo_envios').select('numero_contrato, respuesta').eq('id', envioId).maybeSingle();
  if (error || !data) return { ok: false, code: 'MANUAL_REVIEW', motivo: 'No se pudo leer el envío.' };
  const mapa = await estadosPorContrato(admin, [data.numero_contrato]);
  return evaluarElegibilidad(mapa.get(data.numero_contrato) ?? [], data.respuesta);
}
