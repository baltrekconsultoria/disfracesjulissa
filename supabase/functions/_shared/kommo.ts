// Cliente mínimo de la API v4 de Kommo, compartido por las edge functions.

export interface KommoConfig {
  subdomain: string;
  token: string;
}

export function getKommoConfig(): KommoConfig {
  const subdomain = Deno.env.get('KOMMO_SUBDOMAIN');
  const token = Deno.env.get('KOMMO_ACCESS_TOKEN');
  if (!subdomain || !token) throw new Error('Configuración de Kommo incompleta (subdominio o token).');
  return { subdomain, token };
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
  if (!resp.ok) {
    throw new Error(`Kommo ${resp.status} en ${path}: ${text.slice(0, 400)}`);
  }
  return { status: resp.status, data };
}

/** Normaliza celular peruano al formato internacional 51XXXXXXXXX. */
export function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 9) return `51${digits}`;
  if (digits.length === 11 && digits.startsWith('51')) return digits;
  if (digits.length > 11 && digits.startsWith('51')) return digits.slice(0, 11);
  return digits;
}

export interface ContactInput {
  nombre: string;
  telefono?: string | null;
  dni?: string | null;
  cachedContactId?: number | null;
}

/** Busca por id cacheado, luego por teléfono/DNI; crea el contacto si no existe. */
export async function findOrCreateContact(cfg: KommoConfig, input: ContactInput): Promise<number> {
  if (input.cachedContactId) {
    try {
      const { data } = await kommoFetch(cfg, `/api/v4/contacts/${input.cachedContactId}`);
      if (data?.id) return Number(data.id);
    } catch { /* el contacto pudo eliminarse: seguimos con la búsqueda */ }
  }

  const phone = normalizePhone(input.telefono);
  const queries = [phone, input.dni].filter(Boolean) as string[];
  for (const q of queries) {
    const { data } = await kommoFetch(cfg, `/api/v4/contacts?query=${encodeURIComponent(q)}&limit=1`);
    const found = data?._embedded?.contacts?.[0];
    if (found?.id) return Number(found.id);
  }

  const custom: any[] = [];
  if (phone) custom.push({ field_code: 'PHONE', values: [{ value: `+${phone}`, enum_code: 'WORK' }] });

  const { data } = await kommoFetch(cfg, '/api/v4/contacts', {
    method: 'POST',
    body: JSON.stringify([{
      name: input.nombre || 'CLIENTE',
      ...(custom.length ? { custom_fields_values: custom } : {}),
    }]),
  });
  const id = data?._embedded?.contacts?.[0]?.id;
  if (!id) throw new Error('Kommo no devolvió el contacto creado.');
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
  if (!id) throw new Error('Kommo no devolvió el lead creado.');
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

export async function addLeadNote(cfg: KommoConfig, leadId: number, text: string): Promise<void> {
  await kommoFetch(cfg, `/api/v4/leads/${leadId}/notes`, {
    method: 'POST',
    body: JSON.stringify([{ note_type: 'common', params: { text } }]),
  });
}

export interface UploadedFile { uuid: string; versionUuid?: string | null }

/** Sube un archivo al Drive de Kommo (sesión de una sola parte). */
export async function uploadFile(
  cfg: KommoConfig,
  bytes: Uint8Array,
  fileName: string,
  contentType = 'application/pdf',
): Promise<UploadedFile> {
  const sessionResp = await fetch(`https://drive-${cfg.subdomain}.kommo.com/v1.0/sessions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_name: fileName, file_size: bytes.byteLength, content_type: contentType }),
  });
  const sessionText = await sessionResp.text();
  if (!sessionResp.ok) throw new Error(`Kommo drive ${sessionResp.status}: ${sessionText.slice(0, 300)}`);
  const session = JSON.parse(sessionText);
  const uploadUrl = session?.upload_url;
  if (!uploadUrl) throw new Error('Kommo no devolvió upload_url.');

  const partResp = await fetch(uploadUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/octet-stream' },
    body: bytes,
  });
  const partText = await partResp.text();
  if (!partResp.ok) throw new Error(`Kommo upload ${partResp.status}: ${partText.slice(0, 300)}`);
  const part = partText ? JSON.parse(partText) : {};
  const uuid = part?.uuid ?? session?.uuid;
  if (!uuid) throw new Error('Kommo no devolvió el uuid del archivo.');
  return { uuid: String(uuid), versionUuid: part?.version_uuid ? String(part.version_uuid) : null };
}

export async function attachFileToLead(cfg: KommoConfig, leadId: number, fileUuid: string): Promise<void> {
  await kommoFetch(cfg, `/api/v4/leads/${leadId}/files`, {
    method: 'POST',
    body: JSON.stringify([{ file_uuid: fileUuid }]),
  });
}

export function envNumber(name: string): number | null {
  const raw = Deno.env.get(name);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}
