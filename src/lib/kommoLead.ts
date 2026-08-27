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
