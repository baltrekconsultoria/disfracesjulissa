// Cliente de la API v4 de Kommo + Files API (drive) oficial, compartido por las edge functions.

export interface KommoConfig {
  subdomain: string;
  token: string;
}

export class KommoError extends Error {
  status: number;
  retryable: boolean;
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
  return { subdomain, token };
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

async function kommoFetch(
  cfg: KommoConfig,
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; data: any }> {
  const url = `https://${cfg.subdomain}.kommo.com${path}`;
  const resp = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (resp.status === 204) return { status: 204, data: null };
  const text = await resp.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!resp.ok) throw httpError(path, resp.status, text);
  return { status: resp.status, data };
}

/**
 * Normaliza un celular peruano. Acepta 9XXXXXXXX (9 dígitos) o +51/51 + esos 9 dígitos.
 * Devuelve `+51XXXXXXXXX` o null si no es un móvil peruano válido.
 */
export function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 11 && digits.startsWith('51')) digits = digits.slice(2);
  if (digits.length !== 9 || !digits.startsWith('9')) return null;
  return `+51${digits}`;
}

export interface ContactInput {
  nombre: string;
  telefono?: string | null;
  dni?: string | null;
  cachedContactId?: number | null;
}

/**
 * Busca el contacto por id cacheado y luego por teléfono (búsqueda determinista).
 * Requiere un celular peruano válido: sin él no se crea ni se busca contacto.
 */
export async function findOrCreateContact(cfg: KommoConfig, input: ContactInput): Promise<number> {
  const phone = normalizePhone(input.telefono);
  if (!phone) {
    throw new KommoError(
      'El cliente no tiene un celular peruano válido (9 dígitos que empiezan en 9). Actualice el teléfono del cliente antes de enviar el contrato a Kommo.',
      0,
      false,
    );
  }

  const dniFieldId = envNumber('KOMMO_FIELD_DNI');
  const phoneField = { field_code: 'PHONE', values: [{ value: phone, enum_code: 'MOB' }] };
  const dniField = dniFieldId && input.dni
    ? { field_id: dniFieldId, values: [{ value: String(input.dni) }] }
    : null;

  /** Actualiza SOLO el DNI (y el teléfono normalizado) de un contacto ya existente. */
  const syncExisting = async (contactId: number) => {
    if (!dniField) return;
    try {
      await kommoFetch(cfg, `/api/v4/contacts/${contactId}`, {
        method: 'PATCH',
        body: JSON.stringify({ custom_fields_values: [dniField, phoneField] }),
      });
    } catch { /* el DNI es informativo: no bloquea el envío del contrato */ }
  };

  if (input.cachedContactId) {
    try {
      const { data } = await kommoFetch(cfg, `/api/v4/contacts/${input.cachedContactId}`);
      if (data?.id) {
        await syncExisting(Number(data.id));
        return Number(data.id);
      }
    } catch { /* el contacto pudo eliminarse: seguimos con la búsqueda por teléfono */ }
  }

  // Búsqueda determinista únicamente por teléfono normalizado.
  const { data: search } = await kommoFetch(
    cfg,
    `/api/v4/contacts?query=${encodeURIComponent(phone)}&limit=1`,
  );
  const found = search?._embedded?.contacts?.[0];
  if (found?.id) {
    await syncExisting(Number(found.id));
    return Number(found.id);
  }

  const custom = dniField ? [phoneField, dniField] : [phoneField];
  const { data } = await kommoFetch(cfg, '/api/v4/contacts', {
    method: 'POST',
    body: JSON.stringify([{ name: input.nombre || 'CLIENTE', custom_fields_values: custom }]),
  });
  const id = data?._embedded?.contacts?.[0]?.id;
  if (!id) throw new KommoError('Kommo no devolvió el contacto creado.');
  return Number(id);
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
  const id = data?._embedded?.leads?.[0]?.id;
  if (!id) throw new KommoError('Kommo no devolvió el lead creado.');
  return Number(id);
}

export async function leadExists(cfg: KommoConfig, leadId: number): Promise<boolean> {
  try {
    const { data } = await kommoFetch(cfg, `/api/v4/leads/${leadId}`);
    return Boolean(data?.id);
  } catch {
    return false;
  }
}

export async function updateLeadFields(
  cfg: KommoConfig,
  leadId: number,
  fields: { field_id: number; value: string | number }[],
  extra?: { statusId?: number | null; pipelineId?: number | null },
): Promise<void> {
  const body: any = {};
  if (fields.length) {
    body.custom_fields_values = fields.map((f) => ({ field_id: f.field_id, values: [{ value: f.value }] }));
  }
  if (extra?.statusId) body.status_id = extra.statusId;
  if (extra?.pipelineId) body.pipeline_id = extra.pipelineId;
  if (!Object.keys(body).length) return;
  await kommoFetch(cfg, `/api/v4/leads/${leadId}`, { method: 'PATCH', body: JSON.stringify(body) });
}

/** Nota de texto (resumen). Nunca sustituye al adjunto real. */
export async function addLeadNote(cfg: KommoConfig, leadId: number, text: string): Promise<void> {
  await kommoFetch(cfg, `/api/v4/leads/${leadId}/notes`, {
    method: 'POST',
    body: JSON.stringify([{ note_type: 'common', params: { text } }]),
  });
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
  });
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

async function driveFetch(url: string, cfg: KommoConfig, init: RequestInit = {}) {
  const resp = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${cfg.token}`, ...(init.headers ?? {}) },
  });
  const text = await resp.text();
  if (!resp.ok) throw httpError(`Files API (${url.split('?')[0]})`, resp.status, text);
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return data;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lista de archivos devuelta por el Files API (formato HAL o array plano). */
function filesFromListing(payload: any): any[] {
  if (Array.isArray(payload)) return payload;
  const embedded = payload?._embedded?.files;
  if (Array.isArray(embedded)) return embedded;
  return [];
}

/** UUIDs de versión conocidos de un archivo devuelto por el Files API. */
function versionUuidsOf(file: any): string[] {
  const out: string[] = [];
  const push = (v: unknown) => { if (v) out.push(String(v)); };
  push(file?.version_uuid);
  push(file?.version?.uuid);
  push(file?._embedded?.versions?.[0]?.uuid);
  if (Array.isArray(file?.versions)) file.versions.forEach((v: any) => push(v?.uuid));
  return out;
}

/**
 * El endpoint de subida devuelve el UUID de la VERSIÓN, no del archivo.
 * Resolvemos el file_uuid con el listado oficial filtrando por el nombre (único por
 * contrato + momento) y confirmando que su versión activa es la recién subida.
 */
async function resolveFileUuidByVersion(
  driveUrl: string,
  cfg: KommoConfig,
  fileName: string,
  versionUuid: string,
): Promise<string> {
  for (let intento = 0; intento < 3; intento++) {
    if (intento > 0) await sleep(700 * intento);
    let listing: any;
    try {
      listing = await driveFetch(
        `${driveUrl}/v1.0/files?filter[name]=${encodeURIComponent(fileName)}&limit=50`,
        cfg,
      );
    } catch (e) {
      if (intento === 2) throw e;
      continue;
    }
    const candidatos = filesFromListing(listing).filter((f) => String(f?.name ?? '') === fileName);
    const exacto = candidatos.find((f) => versionUuidsOf(f).includes(versionUuid));
    const uuid = exacto?.uuid ?? exacto?.file_uuid;
    if (uuid) return String(uuid);
  }
  throw new KommoError(
    `No se pudo resolver el file_uuid del archivo "${fileName}" en el Drive de Kommo (versión ${versionUuid}). Reintente en unos minutos.`,
    0,
    true,
  );
}

/**
 * Sube un archivo al Drive de Kommo siguiendo el flujo oficial:
 * sesión → partes multipart respetando max_part_size → resolución del file uuid a partir
 * del uuid de versión devuelto por la última parte.
 */
export async function uploadFile(
  cfg: KommoConfig,
  bytes: Uint8Array,
  fileName: string,
  contentType = 'application/pdf',
): Promise<UploadedFile> {
  const driveUrl = await getDriveUrl(cfg);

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

  let nextUrl: string | null = session?.upload_url ?? null;
  if (!nextUrl) throw new KommoError('Kommo Files API no devolvió upload_url para la sesión.');

  const maxPart = Number(session?.max_part_size);
  const partSize = Number.isFinite(maxPart) && maxPart > 0 ? maxPart : bytes.byteLength;

  let last: any = null;
  let offset = 0;
  while (offset < bytes.byteLength) {
    if (!nextUrl) throw new KommoError('Kommo Files API no devolvió next_url para la siguiente parte.');
    const chunk = bytes.slice(offset, Math.min(offset + partSize, bytes.byteLength));
    const form = new FormData();
    // Sin Content-Type manual: fetch añade el boundary del multipart.
    form.append('file', new Blob([chunk], { type: contentType }), fileName);
    last = await driveFetch(nextUrl, cfg, { method: 'POST', body: form });
    offset += chunk.byteLength;
    nextUrl = last?.next_url ?? null;
  }

  // El `uuid` de la respuesta final es el UUID DE LA VERSIÓN del archivo.
  const versionUuid = last?.uuid ?? last?.version_uuid ?? null;
  if (!versionUuid) {
    throw new KommoError('Kommo Files API no devolvió el uuid de la versión subida.');
  }

  const fileUuid = await resolveFileUuidByVersion(driveUrl, cfg, fileName, String(versionUuid));
  return { uuid: fileUuid, versionUuid: String(versionUuid) };
}

/** Adjunta el archivo al lead con el método oficial (PUT). */
export async function attachFileToLead(cfg: KommoConfig, leadId: number, fileUuid: string): Promise<void> {
  await kommoFetch(cfg, `/api/v4/leads/${leadId}/files`, {
    method: 'PUT',
    body: JSON.stringify([{ file_uuid: fileUuid }]),
  });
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

export function envNumber(name: string): number | null {
  const raw = Deno.env.get(name);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

