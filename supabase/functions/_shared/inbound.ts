// Lógica PURA del inbound Kommo (F2.1): reintentos, guard de orden, clasificación
// de SKU/texto libre, merge conservador de cliente y contrato HTTP del webhook.
// Sin Deno, sin Supabase, sin red: 100% testeable en local.

export const MAX_INTENTOS_INBOUND = 5;
/** Un evento en "procesando" más de 15 minutos se considera colgado. */
export const STUCK_MINUTES_INBOUND = 15;

/** Backoff determinista por número de intento ya consumido (1..5), en minutos. */
const BACKOFF_MINUTOS = [1, 5, 15, 60, 180];

/** Próximo intento a partir del contador de intentos ya consumidos. */
export function proximoIntentoInbound(intentos: number, desde: Date = new Date()): string {
  const idx = Math.min(Math.max(intentos, 1), BACKOFF_MINUTOS.length) - 1;
  return new Date(desde.getTime() + BACKOFF_MINUTOS[idx] * 60_000).toISOString();
}

/** ¿El evento quedó agotado tras este intento? */
export function agotado(intentos: number): boolean {
  return intentos >= MAX_INTENTOS_INBOUND;
}

/** ¿Un evento en `procesando` lleva demasiado tiempo colgado? */
export function estaColgado(
  ultimoIntentoAt: string | null | undefined,
  ahora: Date = new Date(),
  minutos: number = STUCK_MINUTES_INBOUND,
): boolean {
  if (!ultimoIntentoAt) return true;
  const t = Date.parse(ultimoIntentoAt);
  if (!Number.isFinite(t)) return true;
  return ahora.getTime() - t > minutos * 60_000;
}

// ---------------------------------------------------------------------------
// Guard de eventos fuera de orden
// ---------------------------------------------------------------------------

export type MotivoIgnorado =
  | 'evento_fuera_de_orden'
  | 'last_modified_ausente'
  | 'pipeline_distinto'
  | 'stage_distinto';

export type DecisionOrden =
  | { procesar: true }
  | { procesar: false; motivo: MotivoIgnorado };

/**
 * Decide si un evento puede aplicarse sobre la prereserva existente.
 *
 * Kommo entrega `last_modified` en epoch-segundos: dos cambios distintos del
 * mismo lead pueden ocurrir dentro del mismo segundo. Si `status_id` difiere,
 * `dedupe_key` también difiere, por lo que el replay exacto (mismo
 * account/lead/status/last_modified) ya queda protegido por la UNIQUE de
 * `dedupe_key` y NO necesitamos rechazar la igualdad aquí.
 *
 * Reglas:
 *  - sin prereserva previa (o sin `kommo_last_modified`) → se procesa;
 *  - entrante < almacenado → se ignora (`evento_fuera_de_orden`);
 *  - entrante == almacenado → se procesa (dedupe_key UNIQUE protege el replay);
 *  - entrante > almacenado → se procesa;
 *  - entrante sin `last_modified` y ya existe una prereserva con marca temporal →
 *    FAIL-CLOSED: se ignora con `last_modified_ausente`, porque no se puede
 *    demostrar que el evento sea más nuevo y sobrescribir sería destructivo.
 *    (Si no hay prereserva previa no hay nada que destruir y sí se procesa.)
 */
export function decidirOrden(
  incomingLastModified: number | null | undefined,
  almacenadoLastModified: number | null | undefined,
): DecisionOrden {
  if (almacenadoLastModified == null) return { procesar: true };
  if (incomingLastModified == null) return { procesar: false, motivo: 'last_modified_ausente' };
  if (incomingLastModified < almacenadoLastModified) {
    return { procesar: false, motivo: 'evento_fuera_de_orden' };
  }
  return { procesar: true };
}

// ---------------------------------------------------------------------------
// SKU vs. texto libre
// ---------------------------------------------------------------------------

const SKU_RE = /^DJ-\d{6}$/;

export interface ClasificacionSku {
  /** SKUs con forma válida (DJ-000000). */
  skus: string[];
  /** Texto que no tiene forma de SKU y debe revisarlo un humano. */
  textoLibre: string | null;
  /** true cuando TODO el contenido tiene forma de SKU. */
  esSkuExacto: boolean;
}

/**
 * Separa el dato recibido de Kommo en SKUs con forma válida y texto libre.
 * No hace matching difuso: si algo no tiene forma de SKU se marca para revisión.
 */
export function clasificarSkuTexto(raw: string | null | undefined): ClasificacionSku {
  const value = (raw ?? '').trim();
  if (!value) return { skus: [], textoLibre: null, esSkuExacto: false };

  const partes = value.split(/[,;\n\r|]+/).map((p) => p.trim()).filter(Boolean);
  const skus: string[] = [];
  const otros: string[] = [];
  for (const p of partes) {
    const up = p.toUpperCase();
    if (SKU_RE.test(up)) {
      if (!skus.includes(up)) skus.push(up);
    } else {
      otros.push(p);
    }
  }
  return {
    skus,
    textoLibre: otros.length ? otros.join(' | ') : null,
    esSkuExacto: skus.length > 0 && otros.length === 0,
  };
}

// ---------------------------------------------------------------------------
// Merge conservador de cliente (espejo en TS de la regla implementada en la RPC)
// ---------------------------------------------------------------------------

export interface CamposCliente {
  nombre?: string | null;
  dni?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  kommo_contact_id?: number | null;
}

/**
 * Devuelve SOLO los campos que deben escribirse sobre un cliente existente:
 * se completan los vacíos/nulos y jamás se sobrescribe un valor existente.
 */
export function mergeCamposCliente(
  existente: CamposCliente,
  entrante: CamposCliente,
): Partial<CamposCliente> {
  const patch: Partial<CamposCliente> = {};
  const vacio = (v: unknown) => v == null || String(v).trim() === '';
  for (const k of ['nombre', 'dni', 'telefono', 'direccion'] as const) {
    if (vacio(existente[k]) && !vacio(entrante[k])) {
      patch[k] = String(entrante[k]).trim();
    }
  }
  if (existente.kommo_contact_id == null && entrante.kommo_contact_id != null) {
    patch.kommo_contact_id = entrante.kommo_contact_id;
  }
  return patch;
}

/** Diferencias entre el dato de Kommo y el cliente existente, para revisión posterior. */
export function discrepanciasCliente(
  existente: CamposCliente,
  entrante: CamposCliente,
): string[] {
  const out: string[] = [];
  const norm = (v: unknown) => (v == null ? '' : String(v).trim().toUpperCase());
  for (const k of ['nombre', 'dni', 'telefono', 'direccion'] as const) {
    const a = norm(existente[k]);
    const b = norm(entrante[k]);
    if (a && b && a !== b) out.push(k);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Contrato HTTP del webhook
// ---------------------------------------------------------------------------

export type WebhookOutcome =
  | 'unauthorized'
  | 'config_missing'
  | 'bad_request'
  | 'accepted'
  | 'ignored'
  | 'persist_error';

export interface WebhookRespuesta {
  status: number;
  body: Record<string, unknown>;
  /** false para autenticación y config: nunca se escribe payload en la BD. */
  persiste: boolean;
}

/** Contrato HTTP determinista del webhook inbound. */
export function respuestaWebhook(outcome: WebhookOutcome, extra: Record<string, unknown> = {}): WebhookRespuesta {
  switch (outcome) {
    case 'unauthorized':
      return { status: 401, body: { accepted: false, error: 'unauthorized' }, persiste: false };
    case 'config_missing':
      return { status: 503, body: { accepted: false, error: 'config_missing' }, persiste: false };
    case 'bad_request':
      return { status: 400, body: { accepted: false, error: 'bad_request' }, persiste: false };
    case 'ignored':
      return { status: 200, body: { accepted: true, ignored: true, ...extra }, persiste: true };
    case 'persist_error':
      return { status: 500, body: { accepted: false, error: 'persist_error' }, persiste: false };
    case 'accepted':
    default:
      return { status: 200, body: { accepted: true, ignored: false, ...extra }, persiste: true };
  }
}

/** Recorta y limpia un mensaje de error antes de persistirlo o devolverlo. */
export function sanitizarError(e: unknown, max = 500): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : 'Error desconocido';
  return raw
    .replace(/\btoken=[^\s&]+/gi, 'token=***')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/g, 'Bearer ***')
    .split('\n')[0]
    .slice(0, max);
}

// ---------------------------------------------------------------------------
// Emparejamiento automático prereserva → cliente local (Fase B)
// ---------------------------------------------------------------------------

export type OrigenMatch = 'CONTACTO' | 'DNI' | 'TELEFONO';

export interface CandidatosMatch {
  /** Clientes activos con kommo_contact_id = contacto principal del lead. */
  porContacto: string[];
  /** Clientes activos con documento exacto. */
  porDocumento: string[];
  /** Clientes activos con teléfono normalizado exacto. */
  porTelefono: string[];
}

export type ResultadoMatch =
  | { ok: true; clienteId: string; origen: OrigenMatch }
  | { ok: false; motivo: 'sin_candidatos' | 'ambiguo' | 'conflicto'; detalle: string };

/**
 * Elige cliente SOLO si es inequívoco. Prioridad: contacto Kommo → documento → teléfono.
 * - El primer criterio con resultados decide; si tiene >1 candidato → ambiguo.
 * - Si otro criterio con resultados apunta a clientes distintos → conflicto.
 * Nunca crea ni fusiona clientes.
 */
export function emparejarCliente(c: CandidatosMatch): ResultadoMatch {
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
  const criterios: [OrigenMatch, string[]][] = [
    ['CONTACTO', uniq(c.porContacto)],
    ['DNI', uniq(c.porDocumento)],
    ['TELEFONO', uniq(c.porTelefono)],
  ];
  const primero = criterios.find(([, ids]) => ids.length > 0);
  if (!primero) return { ok: false, motivo: 'sin_candidatos', detalle: 'Ningún cliente coincide por contacto, documento o teléfono.' };
  const [origen, ids] = primero;
  if (ids.length > 1) {
    return { ok: false, motivo: 'ambiguo', detalle: `Varios clientes coinciden por ${origen} (${ids.length}). Elija el correcto.` };
  }
  const elegido = ids[0];
  for (const [otro, otrosIds] of criterios) {
    if (otro === origen || otrosIds.length === 0) continue;
    if (!otrosIds.includes(elegido) || otrosIds.length > 1) {
      return { ok: false, motivo: 'conflicto', detalle: `El cliente por ${origen} no coincide con el encontrado por ${otro}. Revise la identidad.` };
    }
  }
  return { ok: true, clienteId: elegido, origen };
}

// ---------------------------------------------------------------------------
// Alta automática de cliente (Fase 1 inbound, 2026-10-19)
// ---------------------------------------------------------------------------

/** Interruptor server-side `KOMMO_INBOUND_ALTA_AUTOMATICA`: solo "true"/"1"/"on" lo activa. Por defecto OFF. */
export function altaAutomaticaActiva(raw: string | null | undefined): boolean {
  return ['true', '1', 'on', 'si', 'sí'].includes(String(raw ?? '').trim().toLowerCase());
}

/** Espejo de `docValido` (src/lib/cliente.ts): DNI/CE/RUC 7–12 dígitos o alfanumérico 8–12. */
export function documentoValido(doc: string | null | undefined): boolean {
  const v = String(doc ?? '').replace(/\s+/g, '').toUpperCase();
  if (!v || /^0+$/.test(v)) return false;
  if (/^\d+$/.test(v)) return v.length >= 7 && v.length <= 12;
  return /^[A-Z0-9]{8,12}$/.test(v);
}

/**
 * Normalización inbound alineada con 2F-4Z (`normalizePhone` en _shared/kommo.ts):
 * - celular peruano histórico (9XXXXXXXX, 51…, 051…, +51…) → +51XXXXXXXXX;
 * - E.164 internacional explícito («+» y 8–15 dígitos) → +<dígitos>;
 * - Perú con «+51» que no sea celular de 9 dígitos empezando en 9 → inválido;
 * - cualquier otro valor sin «+» (país no identificable) → null: nunca se infiere país.
 */
export function normalizarTelefonoInbound(tel: string | null | undefined): string | null {
  const s = String(tel ?? '').trim();
  if (!s) return null;
  const hasPlus = s.startsWith('+');
  const original = s.replace(/\D/g, '');
  if (!original) return null;
  let d = original;
  if (d.length === 12 && d.startsWith('051')) d = d.slice(3);
  else if (d.length === 11 && d.startsWith('51')) d = d.slice(2);
  if (d.length === 9 && d.startsWith('9')) return `+51${d}`;
  if (hasPlus && original.startsWith('51')) return null; // +51 no celular: corrupto
  if (hasPlus && original.length >= 8 && original.length <= 15 && !original.startsWith('0')) return `+${original}`;
  return null;
}

/** true solo si el teléfono es utilizable bajo la política única (E.164 inequívoco). */
export function telefonoValidoInbound(tel: string | null | undefined): boolean {
  return normalizarTelefonoInbound(tel) !== null;
}

export interface CamposAlta {
  kommo_contact_id: number;
  nombre: string;
  dni: string | null;
  telefono: string | null;
  direccion: string | null;
}

export type DecisionAlta =
  | { crear: true; campos: CamposAlta; descartados: string[] }
  | { crear: false; motivo: 'sin_contacto' | 'sin_nombre'; detalle: string };

/**
 * Decide si se puede crear un cliente nuevo con los datos del contacto Kommo.
 * Requiere contacto y nombre del CONTACTO (no del Lead). Documento y teléfono
 * solo se guardan si son válidos; nunca se inventan.
 */
export function decidirAltaCliente(e: {
  kommo_contact_id?: number | null;
  nombreContacto?: string | null;
  dni?: string | null;
  telefono?: string | null;
  direccion?: string | null;
}): DecisionAlta {
  if (!e.kommo_contact_id || e.kommo_contact_id <= 0) {
    return { crear: false, motivo: 'sin_contacto', detalle: 'El Lead no tiene contacto principal en Kommo.' };
  }
  const nombre = String(e.nombreContacto ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!nombre) {
    return { crear: false, motivo: 'sin_nombre', detalle: 'El contacto de Kommo no tiene nombre.' };
  }
  const descartados: string[] = [];
  const docRaw = String(e.dni ?? '').trim();
  const dni = docRaw && documentoValido(docRaw) ? docRaw.replace(/\s+/g, '').toUpperCase() : null;
  if (docRaw && !dni) descartados.push('dni');
  const telRaw = String(e.telefono ?? '').trim();
  const telefono = telRaw ? normalizarTelefonoInbound(telRaw) : null;
  if (telRaw && !telefono) descartados.push('telefono');
  const dir = String(e.direccion ?? '').trim();
  return {
    crear: true,
    campos: { kommo_contact_id: e.kommo_contact_id, nombre, dni, telefono, direccion: dir ? dir.toUpperCase() : null },
    descartados,
  };
}
