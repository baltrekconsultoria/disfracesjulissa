/**
 * Bloque Lovable → Kommo: URL pública del contrato + casillas de evento que disparan
 * los Salesbots de WhatsApp.
 *
 * Lógica PURA (sin red ni DB) para poder testearse completa.
 *
 * Secuencia obligatoria en el envío (ver envio-cola.ts):
 *   PDF → URL → casilla de evento → verificación → ETAPA (última mutación).
 * El trigger real del Salesbot es el movimiento de etapa, por eso la etapa va al final.
 */

/** Campos reales de la cuenta Kommo. */
export const KOMMO_FIELDS = {
  /** Checkbox de evento (los escribe Lovable). */
  EVENTO_RESERVA: 3901473,
  EVENTO_SALIDA_INMEDIATA: 3901475,
  EVENTO_ENTREGA: 3901477,
  /** Checkbox antiduplicado (los escribe SOLO Kommo/Salesbot). */
  ENVIADO_RESERVA: 3901483,
  ENVIADO_SALIDA_INMEDIATA: 3901485,
  ENVIADO_ENTREGA: 3901487,
  /** URL pública del contrato. */
  URL_RESERVA: 3902313,
  URL_ENTREGA: 3902315,
} as const;

/** Campos que Lovable NUNCA debe escribir (antiduplicado del Salesbot). */
export const CAMPOS_PROHIBIDOS: number[] = [
  KOMMO_FIELDS.ENVIADO_RESERVA,
  KOMMO_FIELDS.ENVIADO_SALIDA_INMEDIATA,
  KOMMO_FIELDS.ENVIADO_ENTREGA,
];

export type CasoEnvio = 'RESERVA' | 'SALIDA_INMEDIATA' | 'ENTREGA_POSTERIOR' | 'RESERVA_OMITIDA';

/**
 * Caso de negocio a partir del momento del contrato y del indicador PERSISTENTE
 * de salida inmediata (no de estado del navegador).
 *
 * ACEPTADO + salida inmediata → RESERVA_OMITIDA: se sube y adjunta el PDF, pero
 * deliberadamente NO se marca evento de reserva ni se mueve la etapa, para que el
 * cliente no reciba dos WhatsApp en la misma atención. Es una omisión intencional.
 */
export function casoEnvio(tipo: 'ACEPTADO' | 'RECIBI', salidaInmediata: boolean): CasoEnvio {
  if (tipo === 'ACEPTADO') return salidaInmediata ? 'RESERVA_OMITIDA' : 'RESERVA';
  return salidaInmediata ? 'SALIDA_INMEDIATA' : 'ENTREGA_POSTERIOR';
}

/** Base pública del sistema (sin barra final). */
export function baseUrlPublica(get: (k: string) => string | undefined = (k) => Deno.env.get(k)): string {
  const raw = get('CONTRATO_PUBLIC_BASE_URL') ?? 'https://disfracesjulissa.lovable.app';
  return raw.replace(/\/+$/, '');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esUuid(v: unknown): boolean {
  return typeof v === 'string' && UUID_RE.test(v.trim());
}

/**
 * URL pública (capability URL) del contrato. El token es `kommo_envios.id`:
 * UUID aleatorio, persistente, no secuencial y único por (numero_contrato, tipo).
 */
export function contratoPublicoUrl(envioId: string, base?: string): string {
  if (!esUuid(envioId)) throw new Error('El envío no tiene un identificador válido para construir la URL pública.');
  return `${(base ?? baseUrlPublica()).replace(/\/+$/, '')}/contrato/${envioId.toLowerCase()}`;
}

/** Estado de las casillas de evento leídas del lead. */
export interface EventosLead {
  reserva: boolean;
  salidaInmediata: boolean;
  entrega: boolean;
}

function checkboxOn(lead: any, fieldId: number): boolean {
  const list = lead?.custom_fields_values;
  if (!Array.isArray(list)) return false;
  const f = list.find((c: any) => Number(c?.field_id) === fieldId);
  const v = f?.values?.[0]?.value;
  if (v === true) return true;
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'true' || s === '1';
}

export function leerEventosLead(lead: any): EventosLead {
  return {
    reserva: checkboxOn(lead, KOMMO_FIELDS.EVENTO_RESERVA),
    salidaInmediata: checkboxOn(lead, KOMMO_FIELDS.EVENTO_SALIDA_INMEDIATA),
    entrega: checkboxOn(lead, KOMMO_FIELDS.EVENTO_ENTREGA),
  };
}

/** Lee una URL de contrato ya presente en el lead. */
export function leerUrlLead(lead: any, fieldId: number): string | null {
  const list = lead?.custom_fields_values;
  if (!Array.isArray(list)) return null;
  const f = list.find((c: any) => Number(c?.field_id) === fieldId);
  const v = f?.values?.[0]?.value;
  return v == null || v === '' ? null : String(v);
}

/**
 * Conflictos entre casillas. Nunca se limpia ni resetea historia del lead:
 * ante incompatibilidad se falla cerrado y se reporta.
 */
export function detectarConflicto(caso: CasoEnvio, ev: EventosLead): string | null {
  if (caso === 'RESERVA') {
    if (ev.salidaInmediata) return 'el lead ya está marcado como SALIDA INMEDIATA';
    if (ev.entrega) return 'el lead ya está marcado como ENTREGA';
    return null;
  }
  if (caso === 'SALIDA_INMEDIATA') {
    if (ev.reserva) return 'el lead ya está marcado como RESERVA';
    if (ev.entrega) return 'el lead ya está marcado como ENTREGA';
    return null;
  }
  if (caso === 'ENTREGA_POSTERIOR') {
    // RESERVA marcada es válido y se conserva como trazabilidad.
    if (ev.salidaInmediata) return 'el lead ya está marcado como SALIDA INMEDIATA';
    return null;
  }
  return null;
}

export interface CampoKommo { field_id: number; value: string | number | boolean }

/** Campos (URL + casilla de evento) que corresponden al caso. Nunca incluye *_ENVIADO. */
export function camposEvento(caso: CasoEnvio, url: string): CampoKommo[] {
  switch (caso) {
    case 'RESERVA':
      return [
        { field_id: KOMMO_FIELDS.URL_RESERVA, value: url },
        { field_id: KOMMO_FIELDS.EVENTO_RESERVA, value: true },
      ];
    case 'SALIDA_INMEDIATA':
      return [
        { field_id: KOMMO_FIELDS.URL_ENTREGA, value: url },
        { field_id: KOMMO_FIELDS.EVENTO_SALIDA_INMEDIATA, value: true },
      ];
    case 'ENTREGA_POSTERIOR':
      return [
        { field_id: KOMMO_FIELDS.URL_ENTREGA, value: url },
        { field_id: KOMMO_FIELDS.EVENTO_ENTREGA, value: true },
      ];
    default:
      return [];
  }
}

/** Campo de URL correspondiente al caso (para verificar después del PATCH). */
export function campoUrlDeCaso(caso: CasoEnvio): number | null {
  if (caso === 'RESERVA') return KOMMO_FIELDS.URL_RESERVA;
  if (caso === 'SALIDA_INMEDIATA' || caso === 'ENTREGA_POSTERIOR') return KOMMO_FIELDS.URL_ENTREGA;
  return null;
}

/** Campo de evento correspondiente al caso. */
export function campoEventoDeCaso(caso: CasoEnvio): number | null {
  if (caso === 'RESERVA') return KOMMO_FIELDS.EVENTO_RESERVA;
  if (caso === 'SALIDA_INMEDIATA') return KOMMO_FIELDS.EVENTO_SALIDA_INMEDIATA;
  if (caso === 'ENTREGA_POSTERIOR') return KOMMO_FIELDS.EVENTO_ENTREGA;
  return null;
}

/** Verificación post-PATCH: la URL exacta está presente y la casilla del caso quedó marcada. */
export function verificarCampos(caso: CasoEnvio, lead: any, url: string): { ok: boolean; detalle: string } {
  const campoUrl = campoUrlDeCaso(caso);
  const campoEvento = campoEventoDeCaso(caso);
  if (!campoUrl || !campoEvento) return { ok: true, detalle: 'sin campos que verificar' };
  const urlActual = leerUrlLead(lead, campoUrl);
  const ev = leerEventosLead(lead);
  const marcado =
    caso === 'RESERVA' ? ev.reserva : caso === 'SALIDA_INMEDIATA' ? ev.salidaInmediata : ev.entrega;
  if (urlActual !== url) return { ok: false, detalle: 'la URL del contrato no quedó registrada en el lead' };
  if (!marcado) return { ok: false, detalle: 'la casilla de evento no quedó marcada en el lead' };
  return { ok: true, detalle: 'campos verificados' };
}

/** Guardia dura: ningún campo enviado puede ser un flag del Salesbot. */
export function assertSinFlagsSalesbot(campos: CampoKommo[]): void {
  const prohibido = campos.find((c) => CAMPOS_PROHIBIDOS.includes(c.field_id));
  if (prohibido) {
    throw new Error(`Campo reservado al Salesbot: no se puede escribir ${prohibido.field_id}.`);
  }
}
