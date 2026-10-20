import { crmError } from './error-codes.ts';

function distintos(rows: unknown, campo: string): number[] {
  return Array.from(new Set(((rows ?? []) as Record<string, unknown>[])
    .map((r) => Number(r?.[campo])).filter((n) => Number.isSafeInteger(n) && n > 0)));
}

/**
 * CAS de alquileres.kommo_lead_id para TODAS las filas del contrato:
 * NULL → X persiste; X → X éxito idempotente; Y → conflicto; varios → integridad rota.
 * Nunca sobrescribe un Lead ya establecido.
 */
export async function persistLeadIdCas(db: any, numeroContrato: string, leadId: number): Promise<void> {
  if (!Number.isSafeInteger(leadId) || leadId <= 0) throw new Error('Lead ID inválido.');
  const leer = async () => {
    const { data, error } = await db.from('alquileres').select('kommo_lead_id')
      .eq('numero_contrato', numeroContrato).not('kommo_lead_id', 'is', null);
    if (error) throw crmError('API_TEMPORARY', 'No se pudo verificar el Lead del contrato.', true);
    return distintos(data, 'kommo_lead_id');
  };
  const verificar = (ids: number[]) => {
    if (ids.length > 1) throw crmError('IDENTITY_CONFLICT', `Integridad rota: el contrato ${numeroContrato} tiene varios Leads (${ids.join(', ')}). Requiere revisión manual.`);
    if (ids.length === 1 && ids[0] !== leadId) {
      throw crmError('IDENTITY_CONFLICT', `Conflicto: el contrato ${numeroContrato} ya está vinculado al Lead #${ids[0]}. No se sobrescribió con #${leadId}.`);
    }
  };
  verificar(await leer());
  const { error } = await db.from('alquileres').update({ kommo_lead_id: leadId })
    .eq('numero_contrato', numeroContrato).is('kommo_lead_id', null);
  if (error) throw new Error('No se pudo guardar el Lead del contrato.');
  const despues = await leer();
  verificar(despues);
  if (despues.length !== 1) throw crmError('API_TEMPORARY', 'No se pudo confirmar el Lead guardado del contrato.', true);
}

export type FuenteLead = 'ninguna' | 'consistente' | 'alquileres' | 'cola';
export interface LeadConocido { leadId: number | null; contactId: number | null; fuente: FuenteLead }

/**
 * Reconciliación kommo_envios ↔ alquileres antes de resolver CRM (sin .limit(1)).
 * todos NULL → resolver; X único → usar; X vs Y → conflicto; varios en una tabla → integridad rota.
 * Fuente 'cola' exige validar identidad remota antes de persistir (lo hace el llamador).
 */
export async function reconciliarLeadConocido(db: any, numeroContrato: string): Promise<LeadConocido> {
  const [cola, filas] = await Promise.all([
    db.from('kommo_envios').select('kommo_contact_id, kommo_lead_id').eq('numero_contrato', numeroContrato),
    db.from('alquileres').select('kommo_lead_id').eq('numero_contrato', numeroContrato).not('kommo_lead_id', 'is', null),
  ]);
  if (cola.error) throw new Error('No se pudo verificar el envío previo. No se creará otro Lead.');
  if (filas.error) {
    throw new Error(`No se pudo verificar el lead previamente asociado al contrato ${numeroContrato} (error: ${filas.error.message}). Por seguridad no se creará otro lead.`);
  }
  const leadsCola = distintos(cola.data, 'kommo_lead_id');
  const contactosCola = distintos(cola.data, 'kommo_contact_id');
  const leadsAlq = distintos(filas.data, 'kommo_lead_id');
  if (leadsAlq.length > 1) {
    throw crmError('IDENTITY_CONFLICT', `Inconsistencia de datos: el contrato ${numeroContrato} tiene ${leadsAlq.length} leads de Kommo distintos (${leadsAlq.join(', ')}). Requiere revisión manual.`);
  }
  if (leadsCola.length > 1) {
    throw crmError('IDENTITY_CONFLICT', `Inconsistencia de datos: los envíos del contrato ${numeroContrato} tienen varios Leads (${leadsCola.join(', ')}). Requiere revisión manual.`);
  }
  if (contactosCola.length > 1) {
    throw crmError('IDENTITY_CONFLICT', `Inconsistencia de datos: los envíos del contrato ${numeroContrato} tienen varios Contactos. Requiere revisión manual.`);
  }
  const a = leadsAlq[0] ?? null; const c = leadsCola[0] ?? null;
  if (a && c && a !== c) {
    throw crmError('IDENTITY_CONFLICT', `Conflicto: alquileres (Lead #${a}) y envíos (Lead #${c}) del contrato ${numeroContrato} no coinciden. Requiere revisión manual.`);
  }
  const contactId = contactosCola[0] ?? null;
  if (a && c) return { leadId: a, contactId, fuente: 'consistente' };
  if (a) return { leadId: a, contactId, fuente: 'alquileres' };
  if (c) return { leadId: c, contactId, fuente: 'cola' };
  return { leadId: null, contactId, fuente: 'ninguna' };
}
