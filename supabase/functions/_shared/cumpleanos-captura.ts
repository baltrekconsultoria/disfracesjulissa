// Comercial V3 — prueba controlada de captura de cumpleaños vía Salesbot de Kommo.
// Lógica pura (parseo y correlación) + operaciones Kommo mínimas. Lovable nunca envía WhatsApp:
// solo lanza el Salesbot autorizado sobre un Lead concreto tras confirmación explícita.
import { customFieldByCode, customFieldValue, kommoFetch, KommoError, logKommoCall, logicalEndpoint, mainContactDecision, type KommoConfig } from './kommo.ts';
import { CUMPLE_WHATSAPP_SOURCE_ID } from './cumpleanos-auto.ts';

export const CUMPLE_BOT_ID = 209417; // «DJ - Captura de cumpleaños V3»
export const CAMPO_SOLICITUD = 3914877; // Lead · DJ · Cumpleaños solicitud (UUID escrito por Lovable)
export const CAMPO_RESPUESTA = 3914879; // Lead · DJ · Cumpleaños respuesta (texto del cliente, escrito por el bot)
export const CAMPO_ACUSE = 3914881; // Lead · DJ · Cumpleaños solicitud respondida (UUID leído por el bot AL INICIAR)

export type RespuestaParseada =
  | { tipo: 'fecha'; dia: number; mes: number }
  | { tipo: 'omitir' }
  | { tipo: 'vacia' }
  | { tipo: 'invalida'; motivo: string };

const MAX_DIA = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Acepta «15/08», «15-8», «15.08», «15 08» y opcionalmente un año que se ignora; «OMITIR» = rechazo voluntario. */
export function parsearRespuestaCumpleanos(raw: string | null | undefined): RespuestaParseada {
  const t = String(raw ?? '').normalize('NFKC').trim();
  if (!t) return { tipo: 'vacia' };
  if (/^omitir[.!]?$/i.test(t)) return { tipo: 'omitir' };
  const m = t.match(/^(\d{1,2})\s*[/\-.\s]\s*(\d{1,2})(?:\s*[/\-.\s]\s*(\d{2}|\d{4}))?$/);
  if (!m) return { tipo: 'invalida', motivo: 'formato' };
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) return { tipo: 'invalida', motivo: 'mes' };
  if (dia < 1 || dia > MAX_DIA[mes - 1]) return { tipo: 'invalida', motivo: 'dia' };
  return { tipo: 'fecha', dia, mes };
}

export interface SolicitudRow {
  id: string; cliente_id: string; kommo_contact_id: number; kommo_lead_id: number;
  estado: string; vence_at: string; bot_iniciado_at: string | null; origen?: string;
}
export interface LeadSnapshot { solicitud: string | null; respuesta: string | null; acuse: string | null; contactoPrincipal: number | null; contactoMotivo: string }

export function snapshotLead(lead: any): LeadSnapshot {
  const d = mainContactDecision(lead);
  return {
    solicitud: customFieldValue(lead, CAMPO_SOLICITUD),
    respuesta: customFieldValue(lead, CAMPO_RESPUESTA),
    acuse: customFieldValue(lead, CAMPO_ACUSE),
    contactoPrincipal: d.contactId,
    contactoMotivo: d.motivo,
  };
}

export type Evaluacion =
  | { ok: true; tipo: 'fecha'; dia: number; mes: number }
  | { ok: true; tipo: 'omitir' }
  | { ok: false; code: string; terminal: boolean };

/**
 * Correlación verificable: el bot copia el UUID de CAMPO_SOLICITUD a CAMPO_ACUSE al iniciar (antes de preguntar).
 * Como un Lead con bot lanzado nunca se reutiliza (la RPC lo impide), un acuse igual al UUID acredita que
 * esta ejecución partió de esta solicitud y no de una anterior.
 */
export function evaluarRespuesta(s: SolicitudRow, snap: LeadSnapshot, clienteContacto: number | null, ahora = new Date()): Evaluacion {
  if (s.estado !== 'bot_iniciado') return { ok: false, code: 'estado_cambiado', terminal: false };
  if (new Date(s.vence_at).getTime() <= ahora.getTime()) return { ok: false, code: 'vencida', terminal: true };
  if (snap.contactoPrincipal !== s.kommo_contact_id || clienteContacto !== s.kommo_contact_id) return { ok: false, code: 'identidad_inconsistente', terminal: true };
  if (snap.solicitud !== s.id) return { ok: false, code: 'uuid_incorrecto', terminal: true };
  if (!snap.respuesta) return { ok: false, code: 'sin_respuesta', terminal: false };
  if (snap.acuse !== s.id) return { ok: false, code: 'correlacion_no_acreditada', terminal: true };
  const p = parsearRespuestaCumpleanos(snap.respuesta);
  if (p.tipo === 'omitir') return { ok: true, tipo: 'omitir' };
  if (p.tipo === 'fecha') return { ok: true, tipo: 'fecha', dia: p.dia, mes: p.mes };
  return { ok: false, code: 'fecha_invalida', terminal: true };
}

export function telefonoEnmascarado(contact: any): string | null {
  const tel = customFieldByCode(contact, 'PHONE');
  if (!tel) return null;
  const digits = tel.replace(/\D/g, '');
  return digits.length >= 3 ? `•••${digits.slice(-3)}` : '•••';
}

/** Limpia respuesta y acuse y escribe el UUID; nunca toca etapa ni embudo. */
export async function prepararCamposLead(cfg: KommoConfig, leadId: number, uuid: string): Promise<void> {
  const body = { custom_fields_values: [
    { field_id: CAMPO_RESPUESTA, values: null },
    { field_id: CAMPO_ACUSE, values: null },
    { field_id: CAMPO_SOLICITUD, values: [{ value: uuid }] },
  ] };
  await kommoFetch(cfg, `/api/v4/leads/${leadId}`, { method: 'PATCH', body: JSON.stringify(body) }, 'empty_allowed');
}

/** La plantilla configurada debe existir, ser WABA Marketing/es y estar aprobada para el canal V3. */
export async function verificarPlantillaCumpleanos(cfg: KommoConfig, plantillaId: number): Promise<boolean> {
  const { data } = await kommoFetch(cfg, `/api/v4/chats/templates/${plantillaId}?with=reviews`);
  const reviews = data?._embedded?.reviews;
  return Number(data?.id) === plantillaId && data?.type === 'waba' && data?.waba_category === 'MARKETING'
    && data?.waba_language === 'es' && Array.isArray(reviews)
    && reviews.some((r: any) => Number(r?.source_id) === CUMPLE_WHATSAPP_SOURCE_ID && r?.status === 'approved');
}

/** Timeout/red, 408, 429 y 5xx no acreditan si Kommo aceptó el lanzamiento: nunca se relanzan solos. */
export function lanzamientoInciertoPorEstado(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/** POST /api/v4/bots/{id}/run — 202 con cuerpo text/html es éxito. */
export async function lanzarSalesbot(cfg: KommoConfig, botId: number, leadId: number): Promise<number> {
  const path = `/api/v4/bots/${botId}/run`;
  const baseUrl = cfg.baseUrl ?? `https://${cfg.subdomain}.kommo.com`;
  const started = Date.now();
  let status = 0;
  try {
    const resp = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json', Accept: 'application/problem+json' },
      body: JSON.stringify({ entity_id: leadId, entity_type: 'leads' }),
    });
    status = resp.status;
    await resp.text().catch(() => '');
    if (resp.status !== 202 && resp.status !== 200) {
      const error = new KommoError(`Kommo ${resp.status} al lanzar el Salesbot.`, resp.status, false);
      error.uncertain = lanzamientoInciertoPorEstado(resp.status);
      throw error;
    }
    return resp.status;
  } catch (e) {
    if (e instanceof KommoError) throw e;
    const err = new KommoError('Lanzamiento del Salesbot incierto (red o tiempo).', 0, false);
    err.uncertain = true; throw err;
  } finally {
    logKommoCall({ evt: 'kommo_call', method: 'POST', endpoint: logicalEndpoint(path), mode: 'empty_allowed', status, content_type: null, ms: Date.now() - started, result: status === 202 ? 'ok' : 'error', request_id: null });
  }
}
