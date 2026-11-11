// Cliente de la API v4 de Kommo + Files API (drive) oficial, compartido por las edge functions.
import {
  DRIVE_HARD_LIMIT,
  DRIVE_SAFE_PART,
  binaryPartSize,
  partLimitFromMessage,
  safePartSize,
} from './chunk.ts';
import { normalizeDocument, resolveContactIdentity, type ContactIdentity, type ContactResolution } from './contact-resolver.ts';

export { DRIVE_HARD_LIMIT, DRIVE_SAFE_PART, binaryPartSize, safePartSize };



export interface KommoConfig {
  subdomain: string;
  token: string;
  /** Local-only test seam. Omitted in production, which keeps the official Kommo URL. */
  baseUrl?: string;
}

export class KommoError extends Error {
  status: number;
  retryable: boolean;
  uncertain = false;
  kind: 'http' | 'timeout' | 'network' | 'invalid_response' = 'http';
  constructor(message: string, status = 0, retryable = true) {
    super(message);
    this.name = 'KommoError';
    this.status = status;
    this.retryable = retryable;
  }
}

export function getKommoConfig(): KommoConfig {
  const subdomain = Deno.env.get('KOMMO_SUBDOMAIN');
  const token = Deno.env.get('KOMMO_ACCESS_TOKEN');
  if (!subdomain || !token) {
    throw new KommoError('Configuración de Kommo incompleta: falta KOMMO_SUBDOMAIN o KOMMO_ACCESS_TOKEN.', 0, false);
  }
  const baseUrl = Deno.env.get('KOMMO_BASE_URL');
  if (baseUrl) {
    let parsed: URL;
    try { parsed = new URL(baseUrl); } catch { throw new KommoError('KOMMO_BASE_URL inválida.', 0, false); }
    const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === 'host.docker.internal';
    if (!local) throw new KommoError('KOMMO_BASE_URL solo admite mocks locales.', 0, false);
  }
  return { subdomain, token, ...(baseUrl ? { baseUrl: baseUrl.replace(/\/$/, '') } : {}) };
}

/** Traduce códigos HTTP a mensajes accionables y marca si el reintento tiene sentido. */
function httpError(context: string, status: number, body: string): KommoError {
  const detail = body.slice(0, 300);
  switch (status) {
    case 401:
      return new KommoError(`Kommo 401 en ${context}: token inválido o expirado. Regenere KOMMO_ACCESS_TOKEN.`, 401, false);
    case 403:
      return new KommoError(
        `Kommo 403 en ${context}: la integración no tiene permisos suficientes (revise el scope "Access to files" y los permisos del usuario de la integración).`,
        403,
        false,
      );
    case 404:
      return new KommoError(`Kommo 404 en ${context}: recurso no encontrado. ${detail}`, 404, false);
    case 429:
      return new KommoError(`Kommo 429 en ${context}: límite de peticiones alcanzado, reintente en unos minutos.`, 429, true);
    default:
      if (status >= 500) return new KommoError(`Kommo ${status} en ${context}: error temporal del servidor. ${detail}`, status, true);
      return new KommoError(`Kommo ${status} en ${context}: ${detail}`, status, status !== 400);
  }
}

export const KOMMO_TIMEOUT_MS = 15_000;
export const CREATION_RECHECK_MS = 1_000;
export function invalidKommoResponse(): KommoError {
  const error = new KommoError('Kommo devolvió una respuesta inválida. Intenta de nuevo.', 0, true);
  error.kind = 'invalid_response'; return error;
}
export function entityList(data: any, key: 'contacts' | 'leads', empty204 = false): any[] {
  if (empty204 && data === null) return [];
  const list = data?._embedded?.[key];
  if (!Array.isArray(list) || list.some((row: any) => !Number.isSafeInteger(Number(row?.id)) || Number(row.id) <= 0)) {
    throw invalidKommoResponse();
  }
  return list;
}
function entity(data: any, expectedId: number): any {
  if (!data || Number(data.id) !== expectedId || !Number.isSafeInteger(Number(data.id))) throw invalidKommoResponse();
  return data;
}
/**
 * Semántica explícita de respuesta 2xx:
 *  - 'json_required' (por defecto): lecturas y creaciones; 2xx con cuerpo vacío o no JSON → invalid_response.
 *  - 'empty_allowed': mutaciones cuyo resultado no se usa (vincular archivo, PATCH de Lead, notas);
 *    2xx con cuerpo vacío → éxito (data null); cuerpo no vacío debe seguir siendo JSON válido.
 * Los errores HTTP (4xx/5xx), timeout y red se clasifican igual en ambos modos.
 */
export type KommoResponseMode = 'json_required' | 'empty_allowed';

export async function kommoFetch(
  cfg: KommoConfig, path: string, init: RequestInit = {}, mode: KommoResponseMode = 'json_required',
): Promise<{ status: number; data: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), KOMMO_TIMEOUT_MS);
  const started = Date.now();
  const obs: KommoCallLog = { evt: 'kommo_call', method: String(init.method ?? 'GET').toUpperCase(), endpoint: logicalEndpoint(path), mode, status: 0, content_type: null, ms: 0, result: 'error', request_id: null };
  try {
    const baseUrl = cfg.baseUrl ?? `https://${cfg.subdomain}.kommo.com`;
    const resp = await fetch(`${baseUrl}${path}`, {
      ...init, signal: controller.signal,
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    obs.status = resp.status;
    obs.content_type = resp.headers?.get?.('content-type') ?? null;
    obs.request_id = resp.headers?.get?.('x-request-id') ?? resp.headers?.get?.('x-correlation-id') ?? null;
    if (resp.status === 204) { obs.result = 'empty'; return { status: 204, data: null }; }
    const text = await resp.text();
    if (!resp.ok) { obs.result = 'http_error'; throw httpError(path, resp.status, ''); }
    if (mode === 'empty_allowed' && text.trim() === '') { obs.result = 'empty'; return { status: resp.status, data: null }; }
    let data: any;
    try { data = JSON.parse(text); } catch { obs.result = text.trim() === '' ? 'empty_rejected' : 'invalid_json'; throw invalidKommoResponse(); }
    obs.result = 'ok';
    return { status: resp.status, data };
  } catch (cause) {
    if (cause instanceof KommoError) throw cause;
    obs.result = controller.signal.aborted ? 'timeout' : 'network';
    const error = new KommoError(controller.signal.aborted ? 'Kommo no pudo verificarse: tiempo de espera agotado.' : 'Kommo no pudo verificarse: error de red.', 0, true);
    error.kind = controller.signal.aborted ? 'timeout' : 'network';
    throw error;
  } finally {
    clearTimeout(timer);
    obs.ms = Date.now() - started;
    logKommoCall(obs);
  }
}

/** Registro seguro de cada llamada: sin token, PII, cuerpos ni URLs firmadas. */
export interface KommoCallLog {
  evt: 'kommo_call'; method: string; endpoint: string; mode: KommoResponseMode;
  status: number; content_type: string | null; ms: number; result: string; request_id: string | null;
}
/** Ruta lógica: sin query string y con IDs numéricos/uuid sustituidos por ':id'. */
export function logicalEndpoint(path: string): string {
  return path.split('?')[0]
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '/:id')
    .replace(/\/\d+/g, '/:id');
}
export let logKommoCall = (entry: KommoCallLog): void => {
  try { console.log(JSON.stringify(entry)); } catch { /* nunca bloquea */ }
};
export function setKommoCallLogger(fn: (entry: KommoCallLog) => void): void { logKommoCall = fn; }
export function uncertainCreation(error: unknown): boolean {
  return error instanceof KommoError && (error.status === 0 || error.status >= 500);
}
export function creationUncertain(): KommoError {
  const error = new KommoError('Creación CRM incierta. Requiere reconciliación antes de repetir; no se creará un duplicado automáticamente.', 0, true);
  error.uncertain = true; return error;
}
export function configuredDniField(): number {
  const field = envNumber('KOMMO_FIELD_DNI');
  if (!field || !Number.isSafeInteger(field)) throw new KommoError('Campo DNI de Kommo no configurado. No se resolverá ni creará identidad.', 0, false);
  return field;
}

/**
 * Normaliza un teléfono a E.164 (Fase 2F-4Z).
 * - Móvil peruano histórico: 9XXXXXXXX, 519XXXXXXXX, 0519XXXXXXXX o +519XXXXXXXX → `+51XXXXXXXXX`.
 * - Internacional explícito con «+»: forma E.164 de 8 a 15 dígitos → `+<dígitos>`.
 * - Cualquier otro valor sin «+» que no sea móvil peruano: null (se rechaza).
 * La validación fina por plan de numeración se hace en el frontend (libphonenumber-js);
 * aquí se exige la forma E.164 para no rechazar lo que el frontend ya validó.
 */
export function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const hasPlus = s.startsWith('+');
  const original = s.replace(/\D/g, '');
  if (!original) return null;
  let digits = original;
  if (digits.length === 12 && digits.startsWith('051')) digits = digits.slice(3);
  else if (digits.length === 11 && digits.startsWith('51')) digits = digits.slice(2);
  if (digits.length === 9 && digits.startsWith('9')) return `+51${digits}`;
  if (hasPlus && original.length >= 8 && original.length <= 15) return `+${original}`;
  return null;
}

export interface ContactInput {
  nombre: string;
  telefono?: string | null;
  dni?: string | null;
  cachedContactId?: number | null;
  /** Called before POST so a later persistence failure cannot release creation protection. */
  onCreationAttempt?: () => void | Promise<void>;
}

/** Complete paginated search; never infer identity from a fuzzy first result. */
async function searchContacts(cfg: KommoConfig, query: string): Promise<unknown[]> {
  const contacts: unknown[] = [];
  for (let page = 1; page <= 100; page++) {
    const { data, status } = await kommoFetch(cfg, `/api/v4/contacts?query=${encodeURIComponent(query)}&limit=250&page=${page}`);
    const batch = entityList(data, 'contacts', status === 204);
    contacts.push(...batch);
    if (!data?._links?.next && batch.length < 250) return contacts;
  }
  throw new KommoError('La búsqueda de identidad no pudo completarse. Requiere revisión.', 0, false);
}

export function resolveKommoContact(cfg: KommoConfig, input: ContactIdentity): Promise<ContactResolution> {
  return resolveContactIdentity(input, {
    get: (id) => getContact(cfg, id), search: (query) => searchContacts(cfg, query),
    normalizePhone, dniFieldId: configuredDniField(),
  });
}

/** Reuses only an unequivocal identity; creation remains deferred to contract sending. */
export async function findOrCreateContact(cfg: KommoConfig, input: ContactInput): Promise<number> {
  const resolution = await resolveKommoContact(cfg, {
    kommo_contact_id: input.cachedContactId, dni: input.dni, telefono: input.telefono,
  });
  if (resolution.tipo === 'unico') return resolution.contact_id;
  if (resolution.tipo !== 'sin_candidatos') {
    throw new KommoError('Encontramos más de una identidad posible en Kommo. Revisa el cliente antes de continuar con la vinculación CRM.', 0, false);
  }
  const phone = normalizePhone(input.telefono);
  if (!phone) {
    throw new KommoError(
      'El cliente no tiene un número de celular válido. En Perú: 9 dígitos que empiezan en 9. Extranjero: con código de país (ej. +1…). Actualice el teléfono del cliente antes de enviar el contrato a Kommo.',
      0,
      false,
    );
  }

  const dniFieldId = configuredDniField();
  const phoneField = { field_code: 'PHONE', values: [{ value: phone, enum_code: 'MOB' }] };
  const dniField = dniFieldId && input.dni
    ? { field_id: dniFieldId, values: [{ value: normalizeDocument(input.dni) }] }
    : null;

  const custom = dniField ? [phoneField, dniField] : [phoneField];
  try {
    await input.onCreationAttempt?.();
    const { data } = await kommoFetch(cfg, '/api/v4/contacts', {
      method: 'POST', body: JSON.stringify([{ name: input.nombre || 'CLIENTE', custom_fields_values: custom }]),
    });
    const rows = entityList(data, 'contacts');
    if (rows.length !== 1) throw invalidKommoResponse();
    return Number(rows[0].id);
  } catch (error) {
    if (!uncertainCreation(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, CREATION_RECHECK_MS));
    try {
      const recovered = await resolveKommoContact(cfg, { dni: input.dni, telefono: input.telefono });
      if (recovered.tipo === 'unico') return recovered.contact_id;
    } catch { /* Original POST may have succeeded: never repeat without reconciliation. */ }
    throw creationUncertain();
  }
}


export interface LeadInput {
  contactId: number;
  name: string;
  price?: number | null;
  pipelineId?: number | null;
  statusId?: number | null;
  customFields?: { field_id: number; value: string | number }[];
}

export async function createLead(cfg: KommoConfig, input: LeadInput): Promise<number> {
  const payload: any = {
    name: input.name,
    _embedded: { contacts: [{ id: input.contactId }] },
  };
  if (input.price != null) payload.price = Math.round(input.price);
  if (input.pipelineId) payload.pipeline_id = input.pipelineId;
  if (input.statusId) payload.status_id = input.statusId;
  if (input.customFields?.length) {
    payload.custom_fields_values = input.customFields.map((f) => ({
      field_id: f.field_id,
      values: [{ value: f.value }],
    }));
  }
  const { data } = await kommoFetch(cfg, '/api/v4/leads', {
    method: 'POST',
    body: JSON.stringify([payload]),
  });
  const rows = entityList(data, 'leads');
  if (rows.length !== 1) throw invalidKommoResponse();
  return Number(rows[0].id);
}

export async function leadExists(cfg: KommoConfig, leadId: number): Promise<boolean> {
  try { return Boolean(await getLeadWithContacts(cfg, leadId)); } catch (error) {
    if (error instanceof KommoError && error.status === 404) return false;
    throw error;
  }
}

export async function updateLeadFields(
  cfg: KommoConfig,
  leadId: number,
  fields: { field_id: number; value: string | number | boolean }[],
  extra?: { statusId?: number | null; pipelineId?: number | null },
): Promise<void> {
  const body: any = {};
  if (fields.length) {
    body.custom_fields_values = fields.map((f) => ({ field_id: f.field_id, values: [{ value: f.value }] }));
  }
  if (extra?.statusId) body.status_id = extra.statusId;
  if (extra?.pipelineId) body.pipeline_id = extra.pipelineId;
  if (!Object.keys(body).length) return;
  await kommoFetch(cfg, `/api/v4/leads/${leadId}`, { method: 'PATCH', body: JSON.stringify(body) }, 'empty_allowed');
}

/** Actualiza campos del Contacto ya verificado. Nunca crea ni resuelve identidades. */
export async function updateContactFields(
  cfg: KommoConfig,
  contactId: number,
  fields: { field_id: number; value: string | number | boolean; enum_id?: number }[],
): Promise<void> {
  if (!Number.isSafeInteger(contactId) || contactId <= 0 || !fields.length) throw invalidKommoResponse();
  await kommoFetch(cfg, `/api/v4/contacts/${contactId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      custom_fields_values: fields.map((field) => ({
        field_id: field.field_id,
        values: [{ value: field.value, ...(field.enum_id != null ? { enum_id: field.enum_id } : {}) }],
      })),
    }),
  }, 'empty_allowed');
}

/** Lee exactamente el checkbox configurado. `null` significa que Kommo no devolvió el campo. */
export async function getLeadCheckboxValue(
  cfg: KommoConfig,
  leadId: number,
  fieldId: number,
): Promise<boolean | null> {
  const { data } = await kommoFetch(cfg, `/api/v4/leads/${leadId}`);
  const field = Array.isArray(data?.custom_fields_values)
    ? data.custom_fields_values.find((item: any) => Number(item?.field_id) === fieldId)
    : null;
  const value = field?.values?.[0]?.value;
  if (value === true || value === 1 || value === '1') return true;
  if (value === false || value === 0 || value === '0') return false;
  return null;
}

/** Nota de texto (resumen). Nunca sustituye al adjunto real. */
export async function addLeadNote(cfg: KommoConfig, leadId: number, text: string): Promise<void> {
  await kommoFetch(cfg, `/api/v4/leads/${leadId}/notes`, {
    method: 'POST',
    body: JSON.stringify([{ note_type: 'common', params: { text } }]),
  }, 'empty_allowed');
}

/** Nota de tipo adjunto. `version_uuid` es opcional: solo se envía si es un UUID de versión real. */
export async function addLeadAttachmentNote(
  cfg: KommoConfig,
  leadId: number,
  file: UploadedFile,
  fileName: string,
): Promise<void> {
  const params: Record<string, unknown> = { file_uuid: file.uuid, file_name: fileName };
  if (file.versionUuid) params.version_uuid = file.versionUuid;
  await kommoFetch(cfg, `/api/v4/leads/${leadId}/notes`, {
    method: 'POST',
    body: JSON.stringify([{ note_type: 'attachment', params }]),
  }, 'empty_allowed');
}

/** `uuid` = UUID del archivo; `versionUuid` = UUID de la versión subida (nunca se intercambian). */
export interface UploadedFile { uuid: string; versionUuid: string | null }

/** Resuelve el host del Files API tal y como lo indica la cuenta (nunca se construye a mano). */
export async function getDriveUrl(cfg: KommoConfig): Promise<string> {
  const { data } = await kommoFetch(cfg, '/api/v4/account?with=drive_url');
  const driveUrl = data?.drive_url;
  if (!driveUrl || typeof driveUrl !== 'string') {
    throw new KommoError(
      'La cuenta de Kommo no devolvió drive_url. Verifique que la integración tenga habilitado el scope "Access to files".',
      0,
      false,
    );
  }
  return driveUrl.replace(/\/+$/, '');
}

/** Igual que driveFetch pero exponiendo el status HTTP (necesario para el log estructural). */
async function driveFetchWithStatus(
  url: string,
  cfg: KommoConfig,
  init: RequestInit = {},
): Promise<{ status: number; data: any }> {
  const resp = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${cfg.token}`, ...(init.headers ?? {}) },
  });
  const text = await resp.text();
  if (!resp.ok) throw httpError(`Files API (${url.split('?')[0]})`, resp.status, text);
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return { status: resp.status, data };
}

async function driveFetch(url: string, cfg: KommoConfig, init: RequestInit = {}) {
  const { data } = await driveFetchWithStatus(url, cfg, init);
  return data;
}

const sleep = (ms: number): Promise<void> => new Promise<void>((r) => setTimeout(r, ms));

/** Lista de archivos devuelta por el Files API (formato HAL o array plano). */
function filesFromListing(payload: any): any[] {
  if (Array.isArray(payload)) return payload;
  const embedded = payload?._embedded?.files;
  if (Array.isArray(embedded)) return embedded;
  return [];
}

/**
 * Versiones devueltas por GET /v1.0/files/{file_uuid}/versions.
 * Soporta array plano, _embedded.versions y versions. Si la API devuelve un único
 * objeto de versión, solo se acepta cuando contiene uuid o file_uuid.
 */
export function versionsFromListing(payload: any): any[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  const emb = payload?._embedded?.versions;
  if (Array.isArray(emb)) return emb;
  if (Array.isArray(payload?.versions)) return payload.versions;
  if (payload.uuid || payload.file_uuid) return [payload];
  return [];
}


/** UUIDs de versión conocidos de un archivo devuelto por el Files API. */
export function versionUuidsOf(file: any): string[] {
  const out: string[] = [];
  const push = (v: unknown) => { if (v) out.push(String(v)); };
  push(file?.version_uuid);
  push(file?.version?.uuid);
  const embedded = file?._embedded?.versions;
  if (Array.isArray(embedded)) embedded.forEach((v: any) => push(v?.uuid));
  if (Array.isArray(file?.versions)) file.versions.forEach((v: any) => push(v?.uuid));
  return out;
}

/**
 * Describe la ESTRUCTURA de la respuesta del listado sin exponer datos sensibles
 * (ni UUIDs completos, ni nombres de cliente, ni tokens).
 */
export function describeListing(listing: any): string {
  if (listing === null || listing === undefined) return 'listing=null';
  if (Array.isArray(listing)) return `listing=array len=${listing.length}`;
  if (typeof listing !== 'object') return `listing=${typeof listing}`;
  const partes = [`listing=object keys=[${Object.keys(listing).join(',')}]`];
  const emb = (listing as any)._embedded;
  if (emb && typeof emb === 'object') {
    partes.push(`_embedded.keys=[${Object.keys(emb).join(',')}]`);
    if (Array.isArray(emb.files)) partes.push(`_embedded.files.len=${emb.files.length}`);
  }
  return partes.join(' ');
}

/** Esperas (ms) antes de cada intento de resolución del file_uuid (~15 s acumulados). */
export const RESOLVE_FILE_UUID_DELAYS = [0, 1000, 2000, 4000, 8000];

/**
 * El endpoint de subida devuelve el UUID de la VERSIÓN, no del archivo.
 * Estrategia principal de DESCUBRIMIENTO: listar por tamaño exacto + extensión
 * (filter[name] demostró no localizar el archivo recién subido). La IDENTIDAD sigue
 * siendo exclusivamente el version_uuid exacto. Si no hay tamaño disponible se
 * mantiene el fallback por nombre. Kommo puede tardar en indexar, por eso se
 * reintenta con backoff creciente antes de rendirse con un error reintentable.
 */
export function extensionOf(fileName: string): string {
  const base = String(fileName ?? '').split('/').pop() ?? '';
  const i = base.lastIndexOf('.');
  if (i <= 0 || i === base.length - 1) return '';
  return base.slice(i + 1).toLowerCase();
}

/** URL del listado: por tamaño+extensión si hay fileSize; si no, fallback por nombre. */
export function buildListingUrl(driveUrl: string, fileName: string, fileSize?: number): string {
  const p = new URLSearchParams();
  if (Number.isInteger(fileSize) && (fileSize as number) > 0) {
    p.set('filter[size][unit]', '1');
    p.set('filter[size][from]', String(fileSize));
    p.set('filter[size][to]', String(fileSize));
    const ext = extensionOf(fileName);
    if (ext) p.append('filter[extensions][]', ext);
  } else {
    p.set('filter[name]', fileName);
  }
  p.set('limit', '50');
  return `${driveUrl}/v1.0/files?${p.toString()}`;
}

export async function resolveFileUuidByVersion(
  driveUrl: string,
  cfg: KommoConfig,
  fileName: string,
  versionUuid: string,
  sleepFn: (ms: number) => Promise<void> = sleep,
  fileSize?: number,
): Promise<string> {
  const delays = RESOLVE_FILE_UUID_DELAYS;
  const ultimo = delays.length - 1;
  const sizeOk = Number.isInteger(fileSize) && (fileSize as number) > 0;
  const estrategia = sizeOk ? 'size' : 'name-fallback';
  for (let intento = 0; intento < delays.length; intento++) {
    const espera = delays[intento];
    if (espera > 0) await sleepFn(espera);
    let listing: any;
    let httpStatus = 0;
    try {
      const r = await driveFetchWithStatus(buildListingUrl(driveUrl, fileName, fileSize), cfg);
      listing = r.data;
      httpStatus = r.status;
    } catch (e) {
      console.log(
        `[kommo] resolveFileUuid intento ${intento + 1}/${delays.length}: error HTTP en listado (estrategia=${estrategia})`,
      );
      if (intento === ultimo) throw e;
      continue;
    }
    const archivos = filesFromListing(listing);
    // La coincidencia OBLIGATORIA es por version_uuid exacto. Nombre, tamaño y
    // extensión son solo filtros de descubrimiento / diagnóstico.
    const matchesVersion = archivos.filter((f) => versionUuidsOf(f).includes(versionUuid));
    const exactNameCount = archivos.filter((f) => String(f?.name ?? '') === fileName).length;
    const exactSizeCount = sizeOk
      ? archivos.filter((f) => Number(f?.size) === Number(fileSize)).length
      : 0;
    const versionMatchCount = matchesVersion.length;
    const match = versionMatchCount === 1 ? matchesVersion[0] : undefined;
    const uuid = match ? (match.uuid ?? match.file_uuid) : undefined;
    const extra = versionMatchCount === 1
      ? ` nameMatchesExpected=${String(match?.name ?? '') === fileName ? 'si' : 'no'}`
      : '';
    console.log(
      `[kommo] resolveFileUuid intento ${intento + 1}/${delays.length}: estrategia=${estrategia} httpStatus=${httpStatus} fileSizeAvailable=${sizeOk ? 'si' : 'no'} ${describeListing(listing)} filesFromListing=${archivos.length} exactSizeCount=${exactSizeCount} exactNameCount=${exactNameCount} versionMatchCount=${versionMatchCount} match=${uuid ? 'si' : 'no'}${extra}`,
    );

    if (versionMatchCount > 1) {
      throw new KommoError(
        `Ambigüedad al resolver el file_uuid: ${versionMatchCount} archivos del Drive de Kommo exponen la misma versión. Reintente en unos minutos.`,
        0,
        true,
      );
    }
    if (versionMatchCount === 1 && !uuid) {
      console.log(
        `[kommo] resolveFileUuid intento ${intento + 1}/${delays.length}: versionMatch sin fileUuid`,
      );
      throw new KommoError(
        'El archivo del Drive de Kommo coincide en versión pero no expone uuid/file_uuid. Reintente en unos minutos.',
        0,
        true,
      );
    }
    if (uuid) {
      console.log(
        `[kommo] resolveFileUuid intento ${intento + 1}/${delays.length}: match=direct`,
      );
      return String(uuid);
    }

    // --- Mecanismo oficial de versiones: GET /v1.0/files/{file_uuid}/versions ---
    // Solo se consulta cuando el listado (ya acotado) no expone directamente la versión.
    const candidatos: string[] = [];
    let candidatosSinUuid = 0;
    for (const f of archivos) {
      const cu = f?.uuid ?? f?.file_uuid;
      if (!cu) { candidatosSinUuid++; continue; }
      const s = String(cu);
      if (!candidatos.includes(s)) candidatos.push(s);
    }
    let consultados = 0;
    let totalVersionsParsed = 0;
    const indirectMatches: string[] = [];
    for (let i = 0; i < candidatos.length; i++) {
      const fileUuid = candidatos[i];
      let vStatus = 0;
      let versiones: any[] = [];
      try {
        const r = await driveFetchWithStatus(`${driveUrl}/v1.0/files/${fileUuid}/versions`, cfg);
        vStatus = r.status;
        versiones = versionsFromListing(r.data);
      } catch (e) {
        const st = (e as KommoError)?.status;
        if (st === 401 || st === 403) throw e;
        console.log(
          `[kommo] resolveFileUuid intento ${intento + 1}/${delays.length}: candidateIndex=${i + 1}/${candidatos.length} error HTTP en /versions status=${st ?? 0}`,
        );
        consultados++;
        continue;
      }
      consultados++;
      totalVersionsParsed += versiones.length;
      const encontrada = versiones.find((v) => String(v?.uuid ?? '') === versionUuid);
      console.log(
        `[kommo] resolveFileUuid intento ${intento + 1}/${delays.length}: candidateIndex=${i + 1}/${candidatos.length} httpStatus=${vStatus} versionsParsed=${versiones.length} targetVersionFound=${encontrada ? 'si' : 'no'}`,
      );
      if (!encontrada) continue;
      const declarado = encontrada?.file_uuid;
      if (declarado && String(declarado) !== fileUuid) {
        throw new KommoError(
          'Inconsistencia al resolver el file_uuid: la versión del Drive de Kommo declara otro archivo. Reintente en unos minutos.',
          0,
          true,
        );
      }
      if (!indirectMatches.includes(fileUuid)) indirectMatches.push(fileUuid);
    }
    console.log(
      `[kommo] resolveFileUuid intento ${intento + 1}/${delays.length}: strategy=${estrategia} filesFromListing=${archivos.length} directVersionMatchCount=${versionMatchCount} candidateFileUuidCount=${candidatos.length} candidatesWithoutFileUuid=${candidatosSinUuid} versionsEndpointsConsulted=${consultados} totalVersionsParsed=${totalVersionsParsed} indirectVersionMatchCount=${indirectMatches.length} match=${indirectMatches.length === 1 ? 'versions-endpoint' : 'no'}`,
    );
    if (indirectMatches.length > 1) {
      throw new KommoError(
        `Ambigüedad al resolver el file_uuid: ${indirectMatches.length} archivos del Drive de Kommo declaran la misma versión. Reintente en unos minutos.`,
        0,
        true,
      );
    }
    if (indirectMatches.length === 1) return indirectMatches[0];

  }

  throw new KommoError(
    `No se pudo resolver el file_uuid del archivo "${fileName}" en el Drive de Kommo (versión ${versionUuid}). Reintente en unos minutos.`,
    0,
    true,
  );
}


/**
 * Sube un archivo al Drive de Kommo siguiendo el flujo oficial:
 * sesión → partes BINARIAS directas respetando max_part_size → resolución del file
 * uuid a partir del uuid de versión devuelto por la última parte.
 */

/** Límite duro de tamaño de parte del Drive de Kommo (512 KiB). */
export const DRIVE_MAX_PART = DRIVE_HARD_LIMIT;

/** Extrae el límite real de parte cuando Kommo responde 409 "part limit is: N". */
function partLimitFromError(e: unknown): number | null {
  return partLimitFromMessage(e instanceof Error ? e.message : String(e));
}

/** Resultado de la subida binaria: archivo creado + host del Drive usado. */
export interface UploadedVersion { driveUrl: string; fileUuid: string }

/**
 * Sube el PDF y devuelve el FILE_UUID que informa la respuesta final del upload
 * (checkpoint reanudable). El version_uuid real NO lo devuelve el upload: se obtiene
 * después con `fetchFileByUuid` (GET /v1.0/files/{file_uuid}).
 */
export async function uploadFileVersion(
  cfg: KommoConfig,
  bytes: Uint8Array,
  fileName: string,
  contentType = 'application/pdf',
): Promise<UploadedVersion> {

  const driveUrl = await getDriveUrl(cfg);

  const abrirSesion = async () => {
    const session = await driveFetch(`${driveUrl}/v1.0/sessions`, cfg, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        file_name: fileName,
        file_size: bytes.byteLength,
        content_type: contentType,
      }),
    });

    const maxFile = Number(session?.max_file_size);
    if (Number.isFinite(maxFile) && maxFile > 0 && bytes.byteLength > maxFile) {
      throw new KommoError(
        `El PDF (${(bytes.byteLength / 1048576).toFixed(2)} MB) supera el máximo permitido por Kommo (${(maxFile / 1048576).toFixed(2)} MB).`,
        0,
        false,
      );
    }
    if (!session?.upload_url) {
      throw new KommoError('Kommo Files API no devolvió upload_url para la sesión.');
    }
    return session;
  };

  /**
   * Sube el archivo por partes enviando cada chunk como CUERPO BINARIO DIRECTO
   * (sin multipart/form-data), respetando el max_part_size que informa la sesión.
   */
  const subirPorPartes = async (session: any, limiteConocido: number | null) => {
    const partSize = binaryPartSize(session?.max_part_size, limiteConocido);

    let nextUrl: string | null = session.upload_url;
    let last: any = null;
    let offset = 0;
    while (offset < bytes.byteLength) {
      if (!nextUrl) throw new KommoError('Kommo Files API no devolvió next_url para la siguiente parte.');
      const fin = Math.min(offset + partSize, bytes.byteLength);
      const chunk = bytes.slice(offset, fin);
      last = await driveFetch(nextUrl, cfg, {
        method: 'POST',
        body: chunk,
        headers: { 'Content-Type': contentType },
      });
      offset += chunk.byteLength;
      nextUrl = last?.next_url ?? null;
    }
    return last;
  };


  let last: any;
  try {
    last = await subirPorPartes(await abrirSesion(), null);
  } catch (e) {
    // Kommo informó otro límite de parte: se relee del propio error y se reintenta una
    // vez con sesión nueva usando exactamente ese límite.
    const limite = partLimitFromError(e);
    if (!limite) throw e;
    last = await subirPorPartes(await abrirSesion(), limite);
  }

  // Verificado contra la Files API oficial: el `uuid` de la respuesta final es el
  // UUID DEL ARCHIVO (GET /v1.0/files/{ese uuid} devuelve 200 con uuid === valor).
  const fileUuid = last?.uuid ?? last?.file_uuid ?? null;
  if (!fileUuid) {
    throw new KommoError('Kommo Files API no devolvió el uuid del archivo subido.');
  }

  return { driveUrl, fileUuid: String(fileUuid) };
}

/** Objeto de archivo devuelto por GET /v1.0/files/{file_uuid}. */
export interface DriveFile { uuid: string; versionUuid: string | null; size: number | null; name: string | null }

/** Normaliza el objeto de archivo del Drive de Kommo. */
export function parseDriveFile(data: any): DriveFile {
  const size = Number(data?.size);
  return {
    uuid: data?.uuid ? String(data.uuid) : '',
    versionUuid: data?.version_uuid ? String(data.version_uuid) : null,
    size: Number.isFinite(size) && size > 0 ? size : null,
    name: data?.name != null ? String(data.name) : null,
  };
}

/** GET oficial del archivo. Los errores HTTP se propagan tal cual (401/403/404 incluidos). */
export async function fetchFileByUuid(driveUrl: string, cfg: KommoConfig, fileUuid: string): Promise<DriveFile> {
  const data = await driveFetch(`${driveUrl}/v1.0/files/${fileUuid}`, cfg);
  return parseDriveFile(data);
}

/**
 * Camino normal: conocido el file_uuid, obtiene el version_uuid REAL directamente del
 * objeto de archivo. Fail-closed ante cualquier incoherencia (uuid distinto, versión
 * vacía o tamaño que no cuadra con el PDF subido). No usa búsquedas por nombre/tamaño.
 */
export async function resolveVersionUuidByFile(
  driveUrl: string,
  cfg: KommoConfig,
  fileUuid: string,
  expectedSize?: number,
): Promise<string> {
  const file = await fetchFileByUuid(driveUrl, cfg, fileUuid);
  if (file.uuid !== fileUuid) {
    throw new KommoError(
      'Inconsistencia en el Drive de Kommo: GET /files devolvió un uuid distinto al solicitado.',
      0,
      false,
    );
  }
  if (!file.versionUuid) {
    throw new KommoError(
      'El archivo del Drive de Kommo no expone version_uuid. Reintente en unos minutos.',
      0,
      true,
    );
  }
  if (Number.isInteger(expectedSize) && (expectedSize as number) > 0 && file.size != null && file.size !== expectedSize) {
    throw new KommoError(
      `Inconsistencia de tamaño en el Drive de Kommo: el archivo mide ${file.size} bytes y el PDF subido ${expectedSize}.`,
      0,
      false,
    );
  }
  console.log('[kommo] resolveVersionUuidByFile: uuidOk=si versionUuid=si sizeChecked=' + (file.size != null ? 'si' : 'no'));
  return file.versionUuid;
}

/**
 * Compatibilidad con checkpoints legacy: durante el bug anterior se persistió el
 * FILE_UUID en la columna `kommo_version_uuid`. Si GET /files/{valor} responde 200 con
 * uuid === valor, el checkpoint estaba mal etiquetado y se devuelve la corrección.
 * 404 → no es un archivo (checkpoint de versión real) → null.
 * Cualquier otro error HTTP se propaga (nunca se convierte en silencio).
 */
export async function classifyLegacyCheckpoint(
  driveUrl: string,
  cfg: KommoConfig,
  valor: string,
): Promise<{ fileUuid: string; versionUuid: string | null } | null> {
  let file: DriveFile;
  try {
    file = await fetchFileByUuid(driveUrl, cfg, valor);
  } catch (e) {
    if (e instanceof KommoError && e.status === 404) return null;
    throw e;
  }
  if (file.uuid !== valor) return null;
  return { fileUuid: file.uuid, versionUuid: file.versionUuid };
}

/** Sube el archivo y resuelve su version_uuid (flujo completo, sin checkpoint intermedio). */
export async function uploadFile(
  cfg: KommoConfig,
  bytes: Uint8Array,
  fileName: string,
  contentType = 'application/pdf',
): Promise<UploadedFile> {
  const { driveUrl, fileUuid } = await uploadFileVersion(cfg, bytes, fileName, contentType);
  const versionUuid = await resolveVersionUuidByFile(driveUrl, cfg, fileUuid, bytes.byteLength);
  return { uuid: fileUuid, versionUuid };
}



/**
 * Clasifica cualquier error del envío: si conviene reintentarlo automáticamente y
 * qué mensaje mostrar al operador (sin trazas técnicas ni URLs con tokens).
 */
export function clasificarError(e: unknown): { reintentable: boolean; mensajeUsuario: string; tecnico: string } {
  const tecnico = (e instanceof Error ? e.message : String(e)).slice(0, 1000);
  const status = e instanceof KommoError ? e.status : 0;

  if (/celular peruano|número de celular|numero de celular/i.test(tecnico)) {
    return {
      reintentable: false,
      mensajeUsuario: 'El cliente no tiene un número de celular válido (Perú: 9 dígitos que empiezan en 9; extranjero: con código de país). Actualice el teléfono y reintente.',
      tecnico,
    };
  }
  if (status === 401) {
    return { reintentable: false, mensajeUsuario: 'Las credenciales de Kommo están vencidas o son inválidas. Renueve el acceso de Kommo.', tecnico };
  }
  if (status === 403) {
    return { reintentable: false, mensajeUsuario: 'La integración de Kommo no tiene permisos para adjuntar archivos (scope "Access to files").', tecnico };
  }
  if (/supera el máximo/i.test(tecnico) || /no es un PDF/i.test(tecnico)) {
    return { reintentable: false, mensajeUsuario: tecnico, tecnico };
  }
  if (status === 404) {
    return { reintentable: false, mensajeUsuario: 'Kommo no encontró el lead o contacto asociado al contrato.', tecnico };
  }
  if (status === 409 && /files api/i.test(tecnico)) {
    return {
      reintentable: false,
      mensajeUsuario: 'Kommo rechazó la subida del PDF por conflicto (409). No se reintenta solo: revise el Lead y reintente manualmente.',
      tecnico,
    };
  }
  if (status === 429) {
    return { reintentable: true, mensajeUsuario: 'Kommo está limitando las peticiones. Se reintentará automáticamente.', tecnico };
  }
  if (/part too big|part limit is/i.test(tecnico)) {
    return { reintentable: true, mensajeUsuario: 'El archivo se subió en partes demasiado grandes. Se reintentará automáticamente.', tecnico };
  }
  if (status >= 500 || status === 0) {
    return { reintentable: true, mensajeUsuario: 'Kommo no respondió correctamente. Se reintentará automáticamente.', tecnico };
  }
  return { reintentable: true, mensajeUsuario: 'El envío a Kommo falló y se reintentará automáticamente.', tecnico };
}

/** Espera creciente entre reintentos: 30 s, 2 min, 10 min, 1 h, 6 h. */
export function proximoIntento(intentos: number): string {
  const escalas = [30, 120, 600, 3600, 21600];
  const seg = escalas[Math.min(Math.max(intentos, 1) - 1, escalas.length - 1)];
  return new Date(Date.now() + seg * 1000).toISOString();
}


/** Adjunta el archivo al lead con el método oficial (PUT). */
export async function attachFileToLead(cfg: KommoConfig, leadId: number, fileUuid: string): Promise<void> {
  await kommoFetch(cfg, `/api/v4/leads/${leadId}/files`, {
    method: 'PUT',
    body: JSON.stringify([{ file_uuid: fileUuid }]),
  }, 'empty_allowed');
}

/**
 * Verifica con el GET oficial que el archivo quedó realmente vinculado al lead.
 * Sin confirmación explícita devuelve false: el envío debe quedar en error.
 */
export async function leadHasFile(cfg: KommoConfig, leadId: number, fileUuid: string): Promise<boolean> {
  const { status, data } = await kommoFetch(cfg, `/api/v4/leads/${leadId}/files`);
  if (status === 204 || !data) return false;
  const files = filesFromListing(data);
  if (!files.length) return false;
  return files.some((f) => {
    const uuid = f?.file_uuid ?? f?.uuid ?? f?._embedded?.file?.uuid;
    return uuid ? String(uuid) === fileUuid : false;
  });
}

/** Estado real del lead leído de Kommo (fuente de verdad para la verificación). */
export interface LeadStage { id: number | null; pipelineId: number | null; statusId: number | null }

/** Lee el lead y devuelve su id, embudo y etapa reales. */
export async function getLeadStage(cfg: KommoConfig, leadId: number): Promise<LeadStage> {
  const { data } = await kommoFetch(cfg, `/api/v4/leads/${leadId}`);
  const id = Number(data?.id);
  const pipelineId = Number(data?.pipeline_id);
  const statusId = Number(data?.status_id);
  return {
    id: Number.isFinite(id) && id > 0 ? id : null,
    pipelineId: Number.isFinite(pipelineId) && pipelineId > 0 ? pipelineId : null,
    statusId: Number.isFinite(statusId) && statusId > 0 ? statusId : null,
  };
}

export function describeLeadStage(
  leadId: number,
  actual: LeadStage,
  expected: { statusId?: number | null; pipelineId?: number | null },
): string {
  return `lead ${leadId}: embudo ${actual.pipelineId ?? '—'} (esperado ${expected.pipelineId ?? 'cualquiera'}), etapa ${actual.statusId ?? '—'} (esperada ${expected.statusId ?? 'cualquiera'})`;
}

/**
 * Verifica contra Kommo que el lead quedó realmente en la etapa (y embudo) esperados.
 * Reutilizable desde la cola: nunca se asume el resultado del PATCH.
 */
export async function verifyLeadStage(
  cfg: KommoConfig,
  leadId: number,
  expected: { statusId?: number | null; pipelineId?: number | null },
): Promise<{ ok: boolean; actual: LeadStage; detalle: string }> {
  const actual = await getLeadStage(cfg, leadId);
  const stageOk = !expected.statusId || actual.statusId === expected.statusId;
  const pipeOk = !expected.pipelineId || actual.pipelineId === expected.pipelineId;
  return { ok: stageOk && pipeOk, actual, detalle: describeLeadStage(leadId, actual, expected) };
}

/** Esperas (ms) entre las lecturas de verificación de etapa: inmediata, ~1s, ~2.5s. */
export const STAGE_VERIFY_DELAYS_MS = [0, 1000, 2500];

/**
 * Verificación acotada de la etapa con backoff (3 intentos totales, ~3.5 s máximo).
 * Kommo puede tardar en reflejar el PATCH; nunca hace loops indefinidos.
 */
export async function verifyLeadStageWithBackoff(
  cfg: KommoConfig,
  leadId: number,
  expected: { statusId?: number | null; pipelineId?: number | null },
  opts?: { sleep?: (ms: number) => Promise<void> },
): Promise<{ ok: boolean; actual: LeadStage; detalle: string; intentos: number }> {
  const sleep = opts?.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let last: { ok: boolean; actual: LeadStage; detalle: string } | null = null;
  for (let i = 0; i < STAGE_VERIFY_DELAYS_MS.length; i++) {
    if (STAGE_VERIFY_DELAYS_MS[i] > 0) await sleep(STAGE_VERIFY_DELAYS_MS[i]);
    last = await verifyLeadStage(cfg, leadId, expected);
    console.log(`[kommo] verificación de etapa intento ${i + 1}/${STAGE_VERIFY_DELAYS_MS.length}: ${last.ok ? 'ok' : 'aún no refleja el cambio'}`);
    if (last.ok) return { ...last, intentos: i + 1 };
  }
  return { ...(last as { ok: boolean; actual: LeadStage; detalle: string }), intentos: STAGE_VERIFY_DELAYS_MS.length };
}



export function envNumber(name: string): number | null {
  const raw = Deno.env.get(name);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}



/** Lead completo (incluye contactos embebidos) leído de Kommo. */
export async function getLeadWithContacts(cfg: KommoConfig, leadId: number): Promise<any> {
  const { data } = await kommoFetch(cfg, `/api/v4/leads/${leadId}?with=contacts`);
  return entity(data, leadId);
}

/** Contacto completo de Kommo. */
export async function getContact(cfg: KommoConfig, contactId: number): Promise<any> {
  const { data } = await kommoFetch(cfg, `/api/v4/contacts/${contactId}`);
  return entity(data, contactId);
}

/**
 * Contacto principal del lead SIN elección arbitraria:
 * is_main=true único → ese; un único contacto relacionado → ese; varios sin principal
 * (o varios principales) → null (ambiguo).
 */
export function mainContactId(lead: any): number | null {
  return mainContactDecision(lead).contactId;
}
export function mainContactDecision(lead: any): { contactId: number | null; motivo: 'principal' | 'unico' | 'sin_contacto' | 'ambiguo' } {
  const list = lead?._embedded?.contacts;
  const valid = (Array.isArray(list) ? list : []).filter((c: any) => Number.isSafeInteger(Number(c?.id)) && Number(c?.id) > 0);
  const ids = [...new Set(valid.map((c: any) => Number(c.id)))];
  if (!ids.length) return { contactId: null, motivo: 'sin_contacto' };
  const mains = [...new Set(valid.filter((c: any) => c?.is_main === true).map((c: any) => Number(c.id)))];
  if (mains.length === 1) return { contactId: mains[0], motivo: 'principal' };
  if (mains.length === 0 && ids.length === 1) return { contactId: ids[0], motivo: 'unico' };
  return { contactId: null, motivo: 'ambiguo' };
}

/** Valor de un custom field por field_id (primer valor). */
export function customFieldValue(entity: any, fieldId: number | null): string | null {
  if (!fieldId) return null;
  const list = entity?.custom_fields_values;
  if (!Array.isArray(list)) return null;
  const f = list.find((c: any) => Number(c?.field_id) === fieldId);
  const v = f?.values?.[0]?.value;
  return v == null || v === '' ? null : String(v);
}

/** enum_id del primer valor de un selector de Kommo; no confundir con booleanos. */
export function customFieldOptionId(entity: any, fieldId: number | null): number | null {
  if (!fieldId) return null;
  const field = Array.isArray(entity?.custom_fields_values)
    ? entity.custom_fields_values.find((item: any) => Number(item?.field_id) === fieldId)
    : null;
  const option = Number(field?.values?.[0]?.enum_id);
  return Number.isSafeInteger(option) && option > 0 ? option : null;
}

/** Valor de un custom field por field_code (por ejemplo PHONE). */
export function customFieldByCode(entity: any, code: string): string | null {
  const list = entity?.custom_fields_values;
  if (!Array.isArray(list)) return null;
  const f = list.find((c: any) => String(c?.field_code ?? '').toUpperCase() === code.toUpperCase());
  const v = f?.values?.[0]?.value;
  return v == null || v === '' ? null : String(v);
}

/**
 * Leads (completos) del Contacto. Solo lectura.
 * NUNCA usa filter[contacts_ids]: en producción devolvió Leads de otros Contactos.
 * Misma definición segura que getLeadsDeContacto (relación oficial Contact → with=leads).
 */
export async function getContactLeadsPaginated(cfg: KommoConfig, contactId: number): Promise<any[]> {
  return getLeadsDeContacto(cfg, contactId);
}

/** Un Lead pertenece al Contacto solo si su relación with=contacts lo incluye. */
export function leadPerteneceAContacto(lead: any, contactId: number): boolean {
  const list = lead?._embedded?.contacts;
  return Array.isArray(list) && list.some((c: any) => Number(c?.id) === contactId);
}

export async function getLeadsDeContacto(cfg: KommoConfig, contactId: number): Promise<any[]> {
  const { data } = await kommoFetch(cfg, `/api/v4/contacts/${contactId}?with=leads`);
  entity(data, contactId);
  const refs = entityList(data, 'leads');
  if (refs.length === 0) return [];
  const ids: number[] = [...new Set<number>(refs.map((r: any) => Number(r?.id)).filter((n: number) => Number.isSafeInteger(n) && n > 0))];
  if (!ids.length) return [];
  const result: any[] = [];
  for (let offset = 0; offset < ids.length; offset += 50) {
    const batchIds = ids.slice(offset, offset + 50);
    const qs = batchIds.map((id) => `filter[id][]=${id}`).join('&');
    const { data: leads, status } = await kommoFetch(cfg, `/api/v4/leads?${qs}&with=contacts&limit=50`);
    // Solo los IDs pedidos: cualquier otro resultado se descarta (nunca cuenta como candidato).
    const batch = entityList(leads, 'leads', status === 204).filter((lead: any) => batchIds.includes(Number(lead?.id)));
    if (batchIds.some((id) => !batch.some((lead: any) => Number(lead.id) === id))) {
      throw new KommoError('No se pudieron verificar todos los Leads del Contacto. Requiere revisión antes de crear otro Lead.', 0, true);
    }
    for (const lead of batch) {
      // Si Kommo devuelve la relación inversa y no incluye al Contacto, la relación es inconsistente.
      if (Array.isArray(lead?._embedded?.contacts) && lead._embedded.contacts.length && !leadPerteneceAContacto(lead, contactId)) {
        throw new KommoError('La relación Contacto → Lead de Kommo es inconsistente. Requiere revisión antes de continuar.', 0, true);
      }
    }
    result.push(...batch);
  }
  return result;
}
