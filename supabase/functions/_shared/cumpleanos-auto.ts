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
 * Procedencia del mensaje: la API REST de Kommo (GET /api/v4/events, incoming_chat_message) solo expone
 * id de mensaje, origen y talk_id, sin texto ni marca de edición; el texto solo está en la API de Chats,
 * que exige el secreto del canal (no disponible). Por tanto la procedencia NO es verificable y el
 * registro sin intervención queda deshabilitado en código: toda fecha válida va a revisión administrativa.
 */
export const PROCEDENCIA_MENSAJE_VERIFICABLE = false;

/**
 * Registro sin intervención administrativa: exige procedencia verificada del mensaje entrante (hoy
 * imposible), habilitación expresa, correlación UUID/acuse, identidad y destinatario. Dos lecturas
 * iguales del campo temporal NO prueban procedencia; solo descartan una edición en curso.
 */
export function registroAutomaticoPermitido(g: { habilitado: boolean; procedenciaVerificada: boolean; correlacionOk: boolean; identidadOk: boolean; destinatarioOk: boolean; respuesta1: string | null; respuesta2: string | null }): boolean {
  return g.procedenciaVerificada && g.habilitado && g.correlacionOk && g.identidadOk && g.destinatarioOk && !!g.respuesta1 && g.respuesta1 === g.respuesta2;
}

/** Estado final de una solicitud automática según la evaluación de la respuesta (nunca «confirmada»). */
export function destinoRespuestaAuto(ev: { ok: true; tipo: 'fecha' | 'omitir' } | { ok: false; code: string; terminal: boolean }): 'respuesta_candidata' | 'omitida' | 'vencida' | 'rechazada' | null {
  if ('tipo' in ev) return ev.tipo === 'omitir' ? 'omitida' : 'respuesta_candidata';
  if (!ev.terminal) return null;
  return ev.code === 'vencida' ? 'vencida' : 'rechazada';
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
