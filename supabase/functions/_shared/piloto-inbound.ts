// Piloto digital Kommo → Lovable. Lógica PURA, sin Deno ni red.
//
// Aislamiento del piloto (2F-5F.6F):
// - La autorización vive SOLO en PostgreSQL: app_internal_config, clave
//   'kommo_piloto_inbound' (tabla con RLS exclusiva de service_role: ningún
//   usuario del frontend puede leerla ni modificarla).
// - Predeterminado CERRADO: sin registro, con registro inválido, deshabilitado,
//   vencido o consumido no existe piloto y el alta automática es imposible.
// - El cuerpo de la petición y las variables de entorno antiguas nunca autorizan
//   un Lead, un evento ni un alta.

export const CLAVE_CONTROL_PILOTO = 'kommo_piloto_inbound';

/** Registro crudo almacenado en app_internal_config.value (JSON). */
export interface ControlPilotoRow {
  habilitado?: unknown;
  lead_id?: unknown;
  evento_id?: unknown;
  alta_automatica?: unknown;
  expira_at?: unknown;
  consumida_at?: unknown;
}

export type ControlPiloto =
  /** Cerrado: procesamiento manual normal, SIN alta automática ni piloto. */
  | { modo: 'apagado'; motivo: 'sin_registro' | 'registro_invalido' | 'deshabilitado' | 'expirada' | 'consumida' }
  /** Autorización vigente: solo ese Lead y ese evento pueden procesarse. */
  | { modo: 'piloto'; leadId: number; eventoId: string; alta: boolean; expiraAt: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Interpreta el registro crudo de PostgreSQL. Nunca lanza: cualquier problema
 * devuelve un estado cerrado con su motivo.
 */
export function parseControlPiloto(raw: unknown, ahora: Date): ControlPiloto {
  if (raw == null) return { modo: 'apagado', motivo: 'sin_registro' };
  let row: ControlPilotoRow | null = null;
  if (typeof raw === 'string') {
    try { row = JSON.parse(raw); } catch { return { modo: 'apagado', motivo: 'registro_invalido' }; }
  } else if (typeof raw === 'object') {
    row = raw as ControlPilotoRow;
  }
  if (!row || typeof row !== 'object') return { modo: 'apagado', motivo: 'registro_invalido' };
  if (row.habilitado !== true) return { modo: 'apagado', motivo: 'deshabilitado' };

  const leadTxt = String(row.lead_id ?? '').trim();
  if (!/^\d+$/.test(leadTxt)) return { modo: 'apagado', motivo: 'registro_invalido' };
  const leadId = Number(leadTxt);
  if (!Number.isSafeInteger(leadId) || leadId <= 0) return { modo: 'apagado', motivo: 'registro_invalido' };

  const eventoId = String(row.evento_id ?? '').trim();
  if (!UUID_RE.test(eventoId)) return { modo: 'apagado', motivo: 'registro_invalido' };

  const expira = new Date(String(row.expira_at ?? ''));
  if (Number.isNaN(expira.getTime())) return { modo: 'apagado', motivo: 'registro_invalido' };

  if (row.consumida_at != null) return { modo: 'apagado', motivo: 'consumida' };
  if (expira.getTime() <= ahora.getTime()) return { modo: 'apagado', motivo: 'expirada' };

  return { modo: 'piloto', leadId, eventoId, alta: row.alta_automatica === true, expiraAt: expira.toISOString() };
}

/** ¿La autorización vigente cubre exactamente este Lead y este evento? */
export function controlPermiteEvento(control: ControlPiloto, leadId: unknown, eventoId: unknown): boolean {
  return control.modo === 'piloto'
    && Number(leadId) === control.leadId
    && String(eventoId) === control.eventoId;
}

/**
 * El alta automática SOLO es posible con autorización vigente para el evento
 * exacto, flag de alta en el registro y Lead remoto confirmado igual.
 */
export function controlPermiteAlta(
  control: ControlPiloto,
  leadId: unknown,
  eventoId: unknown,
  leadRemotoId: unknown,
): boolean {
  return controlPermiteEvento(control, leadId, eventoId)
    && control.modo === 'piloto'
    && control.alta
    && Number(leadRemotoId) === control.leadId;
}

/**
 * Marca la autorización como consumida preservando el resto del registro.
 * Devuelve null si ya estaba consumida o el registro es ilegible (CAS falla).
 */
export function marcarConsumida(raw: string, ahora: Date): string | null {
  try {
    const row = JSON.parse(raw);
    if (!row || typeof row !== 'object' || row.consumida_at != null) return null;
    row.consumida_at = ahora.toISOString();
    return JSON.stringify(row);
  } catch {
    return null;
  }
}

export type VerificacionRemota =
  | { ok: true }
  | { ok: false; motivo: 'lead_remoto_distinto' | 'pipeline_distinto' | 'stage_distinto' | 'config_missing' };

/**
 * En piloto, el Lead leído en Kommo debe ser exactamente el del evento y seguir
 * en el embudo y etapa configurados (etapa «datos del cliente»).
 */
export function verificarLeadRemoto(
  eventoLeadId: unknown,
  lead: { id?: unknown; pipeline_id?: unknown; status_id?: unknown } | null | undefined,
  pipelineId: number | null,
  stageId: number | null,
): VerificacionRemota {
  if (!pipelineId || !stageId) return { ok: false, motivo: 'config_missing' };
  if (!lead || Number(lead.id) !== Number(eventoLeadId)) return { ok: false, motivo: 'lead_remoto_distinto' };
  if (Number(lead.pipeline_id) !== pipelineId) return { ok: false, motivo: 'pipeline_distinto' };
  if (Number(lead.status_id) !== stageId) return { ok: false, motivo: 'stage_distinto' };
  return { ok: true };
}

/** Una prereserva convertida nunca se reescribe: su Lead ya es contractual. */
export function prereservaCongelada(estado: string | null | undefined): boolean {
  return estado === 'convertida';
}

/**
 * Un Lead ya usado por un contrato distinto al de su propia prereserva está ocupado:
 * nunca se reasigna ni habilita altas. Lista vacía = libre.
 */
export function leadOcupadoPorOtroContrato(
  contratosConLead: (string | null | undefined)[],
  contratoDePrereserva: string | null | undefined,
): string[] {
  const propios = contratoDePrereserva ? [contratoDePrereserva] : [];
  return [...new Set(contratosConLead.filter((n): n is string => !!n))]
    .filter((n) => !propios.includes(n))
    .sort();
}
