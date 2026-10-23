// Piloto digital Kommo → Lovable (Fase 2F-5E). Lógica PURA, sin Deno ni red.
//
// Aislamiento del piloto:
// - La autorización vive SOLO en variables de servidor:
//     KOMMO_INBOUND_PILOTO_ACTIVO   → interruptor de apagado inmediato ("true"/"1"/"on").
//     KOMMO_INBOUND_PILOTO_LEAD_ID  → único Lead autorizado (entero positivo).
// - Predeterminado CERRADO: sin ambas variables válidas no existe piloto y el alta
//   automática es imposible aunque KOMMO_INBOUND_ALTA_AUTOMATICA esté encendida.
// - El cuerpo de la petición nunca autoriza un Lead.

const ON = ['true', '1', 'on', 'si', 'sí'];
const flag = (raw: string | null | undefined) => ON.includes(String(raw ?? '').trim().toLowerCase());

export type ModoPiloto =
  /** Piloto apagado: comportamiento previo (procesamiento manual, SIN alta automática). */
  | { modo: 'apagado' }
  /** Piloto encendido con un Lead válido: solo ese Lead se reclama y procesa. */
  | { modo: 'piloto'; leadId: number }
  /** Encendido pero mal configurado: fail-closed, no se reclama ningún evento. */
  | { modo: 'bloqueado'; motivo: 'lead_piloto_invalido' };

export function leerModoPiloto(activoRaw: string | null | undefined, leadRaw: string | null | undefined): ModoPiloto {
  if (!flag(activoRaw)) return { modo: 'apagado' };
  const v = String(leadRaw ?? '').trim();
  if (!/^\d+$/.test(v)) return { modo: 'bloqueado', motivo: 'lead_piloto_invalido' };
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) return { modo: 'bloqueado', motivo: 'lead_piloto_invalido' };
  return { modo: 'piloto', leadId: n };
}

/** ¿Se puede reclamar este evento? En piloto, solo eventos del Lead autorizado. */
export function eventoReclamable(modo: ModoPiloto, eventoLeadId: unknown): boolean {
  if (modo.modo === 'bloqueado') return false;
  if (modo.modo === 'apagado') return true;
  return Number(eventoLeadId) === modo.leadId;
}

/**
 * El alta automática SOLO es posible dentro del piloto y para su Lead:
 * piloto encendido + Lead autorizado + flag de alta + Lead remoto confirmado igual.
 * Cambiar únicamente KOMMO_INBOUND_ALTA_AUTOMATICA nunca activa altas globales.
 */
export function altaPermitida(
  modo: ModoPiloto,
  altaFlagRaw: string | null | undefined,
  eventoLeadId: unknown,
  leadRemotoId: unknown,
): boolean {
  if (modo.modo !== 'piloto') return false;
  if (!flag(altaFlagRaw)) return false;
  return Number(eventoLeadId) === modo.leadId && Number(leadRemotoId) === modo.leadId;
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
