// Comercial V3 — política pura de la captura automática de cumpleaños tras una devolución.
// Fail-closed: configuración ausente o inválida = apagado. Sin lista de contactos QA no se procesa nada.
import { normalizePhone } from './kommo.ts';

export const CLAVE_CUMPLE_AUTO = 'kommo_cumpleanos_automatica';
export type ControlCumpleAuto = { activo: false; motivo: string } | {
  activo: true; inicioAt: string; actorId: string; contactosQA: number[]; registroAutomatico: boolean; vigenciaHoras: number;
};

export function parseCumpleAuto(raw: unknown, now = new Date()): ControlCumpleAuto {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!v || typeof v !== 'object' || v.habilitado !== true) return { activo: false, motivo: 'apagado' };
    const inicio = typeof v.inicio_at === 'string' && /T.*(Z|[+-]\d\d:\d\d)$/.test(v.inicio_at) ? Date.parse(v.inicio_at) : NaN;
    const vig = v.vigencia_horas ?? 48;
    if (!Number.isFinite(inicio) || inicio > now.getTime()
      || typeof v.actor_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(v.actor_id)
      || !Array.isArray(v.contactos_qa) || !v.contactos_qa.length
      || !v.contactos_qa.every((id: unknown) => Number.isSafeInteger(id) && Number(id) > 0)
      || (v.registro_automatico != null && typeof v.registro_automatico !== 'boolean')
      || !Number.isInteger(vig) || vig < 1 || vig > 168) return { activo: false, motivo: 'configuracion_invalida' };
    return { activo: true, inicioAt: new Date(inicio).toISOString(), actorId: v.actor_id, contactosQA: v.contactos_qa.map(Number), registroAutomatico: v.registro_automatico === true, vigenciaHoras: vig };
  } catch { return { activo: false, motivo: 'configuracion_invalida' }; }
}

/** El destinatario del Lead (contacto principal) debe tener exactamente el teléfono de la ficha. */
export function destinatarioCoincide(telefonoFicha: string | null | undefined, telefonoKommo: string | null | undefined): boolean {
  const a = normalizePhone(telefonoFicha), b = normalizePhone(telefonoKommo);
  return !!a && a === b;
}

/**
 * Registro sin intervención administrativa: además del UUID/acuse (que nunca basta solo), exige
 * habilitación expresa, identidad y destinatario coincidentes y la misma respuesta en dos lecturas
 * separadas (descarta una edición en curso). Si falta cualquier garantía queda para revisión.
 */
export function registroAutomaticoPermitido(g: { habilitado: boolean; correlacionOk: boolean; identidadOk: boolean; destinatarioOk: boolean; respuesta1: string | null; respuesta2: string | null }): boolean {
  return g.habilitado && g.correlacionOk && g.identidadOk && g.destinatarioOk && !!g.respuesta1 && g.respuesta1 === g.respuesta2;
}

/**
 * Revalidación del alcance QA inmediatamente antes de lanzar el Salesbot: el control se relee y debe
 * seguir activo, incluir el contacto y no haber movido el corte por encima de la devolución.
 */
export function alcanceQAVigente(raw: unknown, contacto: number, recepcionAt: string, now = new Date()): boolean {
  const c = parseCumpleAuto(raw, now);
  return c.activo && c.contactosQA.includes(contacto) && Date.parse(recepcionAt) >= Date.parse(c.inicioAt);
}

/** Códigos por los que una devolución concreta no genera solicitud: se salta y la cola sigue avanzando. */
export const CODIGOS_DEVOLUCION_OMITIBLE = new Set([
  'ya_generada', 'devolucion_no_confirmada', 'contrato_anulado', 'lead_contrato_ambiguo', 'cliente_sin_contacto_kommo',
  'cumpleanos_existente', 'no_encontrada',
]);
