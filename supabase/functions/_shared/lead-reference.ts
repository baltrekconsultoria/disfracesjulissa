import { KommoError } from './kommo.ts';

/** Exact text only: never normalize away institutional leading zeroes. */
export function contractReference(lead: any, fieldId: number): string | null {
  const fields = lead?.custom_fields_values;
  if (fields == null) return null;
  if (!Array.isArray(fields)) throw new KommoError('Referencia contractual inválida.', 0, true);
  const matches = fields.filter((field: any) => Number(field?.field_id) === fieldId);
  if (!matches.length) return null;
  const values = matches.flatMap((field: any) => Array.isArray(field.values) ? field.values : [{ value: undefined }]);
  if (matches.length !== 1 || values.length !== 1 || typeof values[0]?.value !== 'string') {
    throw new KommoError('Referencia contractual inválida o múltiple.', 0, true);
  }
  return values[0].value || null;
}

export function findContractReference(leads: any[], pipeline: number, fieldId: number, contrato: string): number | null {
  const ids = new Set<number>();
  for (const lead of leads) {
    if (Number(lead.pipeline_id) !== pipeline || lead.is_deleted) continue;
    if (contractReference(lead, fieldId) !== contrato) continue;
    const id = Number(lead.id);
    if (!Number.isSafeInteger(id) || id <= 0) throw new KommoError('Lead contractual inválido.', 0, true);
    ids.add(id);
  }
  if (ids.size > 1) throw new KommoError('Error de integridad: varios Leads con la misma referencia contractual.', 0, false);
  return ids.values().next().value ?? null;
}