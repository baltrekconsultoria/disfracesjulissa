// Comercial V3 — política pura de la captura automática de cumpleaños tras una devolución.
// Fail-closed: configuración ausente o inválida = apagado. QA exige una devolución y un contacto exactos;
// operativo exige una activación expresa y nunca interpreta una lista QA vacía como habilitación general.
import { normalizePhone } from './kommo.ts';

export const CLAVE_CUMPLE_AUTO = 'kommo_cumpleanos_automatica';
export const CLAVE_CUMPLE_SCHEDULER = 'kommo_cumpleanos_scheduler';
export const CUMPLE_PLANTILLA_WABA_ID = 145931;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const CUMPLE_WHATSAPP_SOURCE_ID = 31554;
type Mensajeria = { tipo: 'ventana_qa'; validaHasta: string } | { tipo: 'plantilla'; plantillaId: number; fuenteId: number };
type ControlBase = { activo: true; inicioAt: string; actorId: string; registroAutomatico: false; vigenciaHoras: number; mensajeria: Mensajeria };
export type ControlCumpleAuto = { activo: false; motivo: string } | (ControlBase & (
  | { modo: 'qa'; outboxQA: string; contactoQA: number }
  | { modo: 'operativo' }
));

export function parseCumpleAuto(raw: unknown, now = new Date()): ControlCumpleAuto {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!v || typeof v !== 'object' || Array.isArray(v) || v.habilitado !== true) return { activo: false, motivo: 'apagado' };
    const inicio = typeof v.inicio_at === 'string' && /T.*(Z|[+-]\d\d:\d\d)$/.test(v.inicio_at) ? Date.parse(v.inicio_at) : NaN;
    const vig = v.vigencia_horas ?? 48;
    if (!Number.isFinite(inicio) || inicio > now.getTime()
      || typeof v.actor_id !== 'string' || !UUID.test(v.actor_id)
      || (v.registro_automatico != null && typeof v.registro_automatico !== 'boolean')
      || v.registro_automatico === true
      || !Number.isInteger(vig) || vig < 1 || vig > 168) return { activo: false, motivo: 'configuracion_invalida' };
    const ventana = typeof v.whatsapp_ventana_hasta === 'string' && /T.*(Z|[+-]\d\d:\d\d)$/.test(v.whatsapp_ventana_hasta) ? Date.parse(v.whatsapp_ventana_hasta) : NaN;
    const plantillaValida = v.plantilla_waba_id === CUMPLE_PLANTILLA_WABA_ID;
    const fuenteValida = v.fuente_whatsapp_id === CUMPLE_WHATSAPP_SOURCE_ID;
    let mensajeria: Mensajeria;
    if (v.modo === 'qa' && Number.isFinite(ventana) && ventana <= now.getTime() + 86400000
      && v.plantilla_waba_id == null && v.fuente_whatsapp_id == null) {
      mensajeria = { tipo: 'ventana_qa', validaHasta: new Date(ventana).toISOString() };
    } else if (plantillaValida && fuenteValida && v.whatsapp_ventana_hasta == null) {
      mensajeria = { tipo: 'plantilla', plantillaId: Number(v.plantilla_waba_id), fuenteId: CUMPLE_WHATSAPP_SOURCE_ID };
    } else return { activo: false, motivo: 'mensajeria_no_configurada' };
    const base = {
      activo: true as const, inicioAt: new Date(inicio).toISOString(), actorId: v.actor_id,
      registroAutomatico: false as const, vigenciaHoras: vig, mensajeria,
    };
    if (v.modo === 'qa') {
      if (typeof v.outbox_qa_id !== 'string' || !UUID.test(v.outbox_qa_id)
        || !Array.isArray(v.contactos_qa) || v.contactos_qa.length !== 1
        || !Number.isSafeInteger(v.contactos_qa[0]) || Number(v.contactos_qa[0]) <= 0) {
        return { activo: false, motivo: 'configuracion_invalida' };
      }
      return { ...base, modo: 'qa', outboxQA: v.outbox_qa_id, contactoQA: Number(v.contactos_qa[0]) };
    }
    if (v.modo === 'operativo') {
      if (v.outbox_qa_id != null || v.contactos_qa != null) return { activo: false, motivo: 'configuracion_invalida' };
      return { ...base, modo: 'operativo' };
    }
    return { activo: false, motivo: 'configuracion_invalida' };
  } catch { return { activo: false, motivo: 'configuracion_invalida' }; }
}

/** La programación es un segundo apagado: solo el cron horario preparado puede llamar en automático. */
export function schedulerCumpleHabilitado(raw: unknown): boolean {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Boolean(v && typeof v === 'object' && !Array.isArray(v)
      && v.habilitado === true && v.cron === '51 * * * *');
  } catch { return false; }
}

/** Una ventana vencida no autoriza nuevos envíos, pero sí seguir leyendo respuestas ya iniciadas. */
export function mensajeriaLocalVigente(c: Extract<ControlCumpleAuto, { activo: true }>, now = new Date()): boolean {
  return c.mensajeria.tipo === 'plantilla' || Date.parse(c.mensajeria.validaHasta) > now.getTime();
}

/** El destinatario del Lead (contacto principal) debe tener exactamente el teléfono de la ficha. */
export function destinatarioCoincide(telefonoFicha: string | null | undefined, telefonoKommo: string | null | undefined): boolean {
  const a = normalizePhone(telefonoFicha), b = normalizePhone(telefonoKommo);
  return !!a && a === b;
}

/**
 * Procedencia del mensaje: la API REST de Kommo no ofrece texto y autor verificables. Por tanto
 * toda fecha válida va a revisión administrativa; dos lecturas iguales no prueban procedencia.
 */
export const PROCEDENCIA_MENSAJE_VERIFICABLE = false;

export function registroAutomaticoPermitido(g: { habilitado: boolean; procedenciaVerificada: boolean; correlacionOk: boolean; identidadOk: boolean; destinatarioOk: boolean; respuesta1: string | null; respuesta2: string | null }): boolean {
  return g.procedenciaVerificada && g.habilitado && g.correlacionOk && g.identidadOk && g.destinatarioOk && !!g.respuesta1 && g.respuesta1 === g.respuesta2;
}

/** Estado final de una solicitud automática según la evaluación de la respuesta (nunca «confirmada»). */
export function destinoRespuestaAuto(ev: { ok: true; tipo: 'fecha' | 'omitir' } | { ok: false; code: string; terminal: boolean }): 'respuesta_candidata' | 'omitida' | 'vencida' | 'rechazada' | null {
  if ('tipo' in ev) return ev.tipo === 'omitir' ? 'omitida' : 'respuesta_candidata';
  if (!ev.terminal) return null;
  return ev.code === 'vencida' ? 'vencida' : 'rechazada';
}

/** Alcance común, revalidado antes de preparar campos y antes del único lanzamiento posible. */
export function alcanceDevolucionVigente(
  raw: unknown,
  devolucion: { contacto: number; recepcionAt: string; outboxId: string },
  now = new Date(),
): boolean {
  const c = parseCumpleAuto(raw, now);
  if (!c.activo || !Number.isFinite(Date.parse(devolucion.recepcionAt))
    || Date.parse(devolucion.recepcionAt) < Date.parse(c.inicioAt)) return false;
  return c.modo === 'operativo'
    || (c.outboxQA === devolucion.outboxId && c.contactoQA === devolucion.contacto);
}

/** Códigos propios de una devolución que no deben convertirse en un lanzamiento. */
export const CODIGOS_DEVOLUCION_OMITIBLE = new Set([
  'ya_generada', 'devolucion_no_confirmada', 'contrato_anulado', 'lead_contrato_ambiguo', 'cliente_sin_contacto_kommo',
  'cumpleanos_existente', 'no_encontrada', 'lead_reutilizado', 'solicitud_abierta', 'cliente_no_disponible',
  'consentimiento_ausente', 'consentimiento_revocado', 'baja', 'omitida_sin_reingreso', 'telefono_invalido', 'telefono_cambio',
]);
