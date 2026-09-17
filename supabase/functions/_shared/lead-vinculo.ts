/**
 * Vínculo con un Lead YA EXISTENTE de Kommo.
 *
 * Reglas duras (fail-closed) usadas tanto por la verificación de solo lectura
 * (`kommo-validate-lead`) como por la resolución del contrato (`contrato-lead.ts`).
 * Cuando el operador indica un lead explícito, ESE lead y SU contacto principal son
 * la fuente de verdad del CRM: nunca se busca ni se crea otro contacto por teléfono.
 */

export type MotivoLeadInvalido =
  | 'lead_not_found'
  | 'pipeline_mismatch'
  | 'no_contact'
  | 'ambiguous_contact';

export interface LeadInfo {
  lead_id: number;
  lead_nombre: string | null;
  pipeline_id: number | null;
  status_id: number | null;
  contact_id: number;
}

export type EvaluacionLead =
  | { valid: true; reason?: undefined; info: LeadInfo }
  | { valid: false; reason: MotivoLeadInvalido; info?: undefined };

/**
 * Contacto principal INEQUÍVOCO del lead.
 * - 0 contactos → `no_contact`.
 * - >1 contactos sin exactamente un `is_main` → `ambiguous_contact` (revisión humana).
 * Nunca se elige "el primero" de forma arbitraria.
 */
export function contactoPrincipalInequivoco(
  lead: unknown,
): { ok: true; contactId: number } | { ok: false; reason: 'no_contact' | 'ambiguous_contact' } {
  const list = (lead as any)?._embedded?.contacts;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, reason: 'no_contact' };

  const validos = list
    .map((c: any) => ({ id: Number(c?.id), main: Boolean(c?.is_main) }))
    .filter((c) => Number.isFinite(c.id) && c.id > 0);
  if (validos.length === 0) return { ok: false, reason: 'no_contact' };

  const principales = validos.filter((c) => c.main);
  if (principales.length === 1) return { ok: true, contactId: principales[0].id };
  if (principales.length > 1) return { ok: false, reason: 'ambiguous_contact' };
  // Sin marca is_main: sólo es inequívoco cuando hay exactamente un contacto.
  if (validos.length === 1) return { ok: true, contactId: validos[0].id };
  return { ok: false, reason: 'ambiguous_contact' };
}

/** Evalúa un lead ya leído de Kommo: existencia, embudo y contacto principal. */
export function evaluarLead(
  lead: unknown,
  pipelineConfigurado: number | null,
): EvaluacionLead {
  const id = Number((lead as any)?.id);
  if (!Number.isFinite(id) || id <= 0) return { valid: false, reason: 'lead_not_found' };

  const pipelineId = Number((lead as any)?.pipeline_id);
  const pipeline = Number.isFinite(pipelineId) && pipelineId > 0 ? pipelineId : null;
  if (pipelineConfigurado && pipeline !== pipelineConfigurado) {
    return { valid: false, reason: 'pipeline_mismatch' };
  }

  const contacto = contactoPrincipalInequivoco(lead);
  if (contacto.ok === false) return { valid: false, reason: contacto.reason };

  const statusId = Number((lead as any)?.status_id);
  return {
    valid: true,
    info: {
      lead_id: id,
      lead_nombre: (lead as any)?.name ? String((lead as any).name) : null,
      pipeline_id: pipeline,
      status_id: Number.isFinite(statusId) && statusId > 0 ? statusId : null,
      contact_id: contacto.contactId,
    },
  };
}

/** Mensaje en español para cada motivo de invalidez. */
export function mensajeLeadInvalido(reason: MotivoLeadInvalido, leadId: number): string {
  switch (reason) {
    case 'lead_not_found':
      return `El Lead Kommo #${leadId} no existe o no está disponible. Revise el vínculo antes de continuar.`;
    case 'pipeline_mismatch':
      return `El Lead Kommo #${leadId} pertenece a otro embudo. No se puede vincular ni mover entre embudos.`;
    case 'no_contact':
      return `El Lead Kommo #${leadId} no tiene un contacto asociado. Asocie el contacto en Kommo antes de continuar.`;
    case 'ambiguous_contact':
      return `El Lead Kommo #${leadId} tiene varios contactos y ninguno marcado como principal. Requiere revisión humana.`;
  }
}

/**
 * Conflicto de identidad entre el contacto ya guardado en el cliente local y el
 * contacto REAL del lead. Nunca se sustituye, fusiona ni se crea otro contacto.
 */
export function conflictoContacto(
  clienteContactId: number | null | undefined,
  leadContactId: number,
  leadId: number,
): string | null {
  const actual = Number(clienteContactId);
  if (!Number.isFinite(actual) || actual <= 0) return null;
  if (actual === leadContactId) return null;
  return (
    `Este cliente local ya está vinculado al contacto Kommo #${actual}, pero el Lead #${leadId} ` +
    `pertenece al contacto #${leadContactId}. Revise la identidad antes de continuar.`
  );
}
