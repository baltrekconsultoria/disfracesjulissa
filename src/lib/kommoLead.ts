/**
 * Vinculación de un contrato con un lead YA EXISTENTE de Kommo.
 * Sólo lógica pura + una consulta de lectura: nunca llama a la API de Kommo
 * desde el frontend ni maneja tokens.
 */

export type ParseLeadIdResult =
  | { ok: true; leadId: number; reason?: undefined }
  | { ok: false; reason: "empty" | "invalid"; raw: string };

/** Acepta únicamente un entero positivo (sin signo, sin decimales, sin espacios internos). */
export function parseLeadIdParam(raw: string | null | undefined): ParseLeadIdResult {
  const value = (raw ?? "").trim();
  if (!value) return { ok: false, reason: "empty", raw: value };
  if (!/^\d+$/.test(value)) return { ok: false, reason: "invalid", raw: value };
  const leadId = Number(value);
  if (!Number.isSafeInteger(leadId) || leadId <= 0) return { ok: false, reason: "invalid", raw: value };
  return { ok: true, leadId };
}

/** Cliente mínimo requerido (compatible con el cliente de Lovable Cloud). */
export interface LeadLookupClient {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: unknown) => Promise<{ data: unknown; error: unknown }>;
    };
  };
}

export interface ContratosConLead {
  /** Números de contrato distintos ya asociados a ese lead. */
  numeros: string[];
  /** true si la consulta falló: la UI debe avisar, no bloquear en silencio. */
  errored: boolean;
}

/**
 * Devuelve los `numero_contrato` distintos que ya usan ese `kommo_lead_id`.
 * Se usa para advertir al operador antes de reutilizar un lead en otro contrato.
 */
export async function buscarContratosConLead(
  client: LeadLookupClient,
  leadId: number,
): Promise<ContratosConLead> {
  const { data, error } = await client
    .from("alquileres")
    .select("numero_contrato")
    .eq("kommo_lead_id", leadId);
  if (error) return { numeros: [], errored: true };
  const numeros = Array.from(
    new Set(
      ((data ?? []) as { numero_contrato?: string | null }[])
        .map((r) => r?.numero_contrato)
        .filter((n): n is string => !!n),
    ),
  ).sort();
  return { numeros, errored: false };
}

/* ------------------------------------------------------------------ *
 * Origen del cliente en el paso 2: local (presencial) o Lead de Kommo *
 * ------------------------------------------------------------------ */

export type OrigenCliente = "local" | "kommo";

/** Un ?lead_id= válido selecciona automáticamente la modalidad "Lead de Kommo". */
export function origenInicialCliente(leadId: number | null | undefined): OrigenCliente {
  return Number.isSafeInteger(Number(leadId)) && Number(leadId) > 0 ? "kommo" : "local";
}

export interface LeadVerificado {
  lead_id: number;
  lead_nombre: string | null;
  pipeline_id: number | null;
  status_id: number | null;
  contact_id: number;
  contacto_nombre: string | null;
  contacto_telefono: string | null;
}

export type VinculoLead =
  | { estado: "idle" }
  | { estado: "verificando" }
  | { estado: "valido"; lead: LeadVerificado }
  | { estado: "invalido"; mensaje: string };

/**
 * Interpreta la respuesta de la función de verificación (solo lectura).
 * Todo lo que no sea un lead explícitamente válido bloquea el vínculo.
 */
export function interpretarValidacionLead(raw: unknown): VinculoLead {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object") {
    return { estado: "invalido", mensaje: "No se pudo verificar el Lead de Kommo." };
  }
  const leadId = Number(r.lead_id);
  const contactId = Number(r.contact_id);
  if (r.valid === true && leadId > 0 && contactId > 0) {
    return {
      estado: "valido",
      lead: {
        lead_id: leadId,
        lead_nombre: (r.lead_nombre as string) ?? null,
        pipeline_id: r.pipeline_id == null ? null : Number(r.pipeline_id),
        status_id: r.status_id == null ? null : Number(r.status_id),
        contact_id: contactId,
        contacto_nombre: (r.contacto_nombre as string) ?? null,
        contacto_telefono: (r.contacto_telefono as string) ?? null,
      },
    };
  }
  const mensaje = typeof r.message === "string" && r.message
    ? r.message
    : "El Lead de Kommo no es válido para vincularlo a un contrato.";
  return { estado: "invalido", mensaje };
}

/** En modalidad "Lead de Kommo" no se puede avanzar sin un vínculo verificado. */
export function puedeContinuarPaso2(
  origen: OrigenCliente,
  vinculo: VinculoLead,
  clienteOk: boolean,
): boolean {
  if (!clienteOk) return false;
  if (origen === "local") return true;
  return vinculo.estado === "valido";
}

/**
 * Datos de Kommo utilizables como SUGERENCIA para la ficha local.
 * Nunca alteran la identidad CRM (lead_id + contact_id del lead verificado).
 */
export function sugerenciasClienteDesdeLead(
  lead: LeadVerificado,
): { nombre: string | null; telefono: string | null } {
  return {
    nombre: lead.contacto_nombre ?? lead.lead_nombre ?? null,
    telefono: lead.contacto_telefono ?? null,
  };
}

/**
 * Compatibilidad entre el cliente local y el contacto REAL del lead verificado.
 * Nunca sustituye, fusiona ni desvincula: solo informa del conflicto (fail-closed en UI).
 */
export function conflictoClienteLead(
  origen: OrigenCliente,
  vinculo: VinculoLead,
  clienteContactId: number | null | undefined,
): string | null {
  if (origen !== "kommo") return null;
  if (vinculo.estado !== "valido") return null;
  const propio = Number(clienteContactId);
  if (!Number.isSafeInteger(propio) || propio <= 0) return null;
  if (propio === vinculo.lead.contact_id) return null;
  return (
    `Este cliente local está vinculado a otro contacto de Kommo. ` +
    `El Lead #${vinculo.lead.lead_id} pertenece a un contacto diferente. ` +
    `Revise la identidad antes de continuar. ` +
    `(Contacto cliente: #${propio} · Contacto del Lead: #${vinculo.lead.contact_id})`
  );
}

// ---- Detección automática de Lead abierto del contacto del cliente ----
export interface LeadDetectado { lead_id: number; lead_nombre: string | null; status_id: number | null }
export type DeteccionLead =
  | { tipo: "ninguno" }
  | { tipo: "unico"; lead: LeadDetectado }
  | { tipo: "varios"; candidatos: LeadDetectado[] }
  | { tipo: "error"; mensaje: string };

/** Interpreta la respuesta de `kommo-validate-lead` en modo detección. Nunca elige entre varios. */
export function interpretarDeteccionLeads(data: any): DeteccionLead {
  if (!data || data.success !== true) {
    return { tipo: "error", mensaje: data?.message ?? "No se pudieron consultar los Leads del contacto." };
  }
  const lista: LeadDetectado[] = (Array.isArray(data.candidatos) ? data.candidatos : [])
    .map((c: any) => ({
      lead_id: Number(c?.lead_id),
      lead_nombre: c?.lead_nombre ?? null,
      status_id: c?.status_id ?? null,
    }))
    .filter((c: LeadDetectado) => Number.isSafeInteger(c.lead_id) && c.lead_id > 0);
  const unicos = lista.filter((c, i) => lista.findIndex((x) => x.lead_id === c.lead_id) === i);
  if (unicos.length === 0) return { tipo: "ninguno" };
  if (unicos.length === 1) return { tipo: "unico", lead: unicos[0] };
  return { tipo: "varios", candidatos: unicos };
}

/** Sólo se detecta automáticamente si el cliente tiene contacto y el operador no fijó un Lead. */
export function debeDetectarLead(opts: { contactId: number | null | undefined; leadInput: string; leadDesdeUrl: boolean }): boolean {
  const c = Number(opts.contactId);
  return Number.isSafeInteger(c) && c > 0 && !opts.leadInput.trim() && !opts.leadDesdeUrl;
}
