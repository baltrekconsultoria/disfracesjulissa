import { getLeadStage, KommoError, updateLeadFields, type KommoConfig } from './kommo.ts';

export type DevolucionStageConfig = { pipelineId: number; stageId: number; sourceStageIds: readonly number[] };
export type DevolucionStageResult = 'etapa_confirmada_previa' | 'etapa_confirmada_post_patch';

/** A confirmed 4xx is safe to compensate; a lost/5xx PATCH is not. */
export class DevolucionStageError extends Error {
  constructor(
    readonly code: 'LEAD_STAGE_PATCH_REJECTED' | 'LEAD_STAGE_UNCERTAIN' | 'LEAD_STAGE_SOURCE_NOT_ALLOWED',
    readonly patch: 'confirmed_failed' | 'uncertain' | 'not_attempted',
  ) { super(code); this.name = 'DevolucionStageError'; }
}

/**
 * Mueve una sola vez y confirma siempre leyendo Kommo. Si PATCH es incierto,
 * relee antes de informar error: nunca vuelve a hacer PATCH a ciegas.
 */
export async function confirmarEtapaDevolucion(
  cfg: KommoConfig,
  leadId: number,
  expected: DevolucionStageConfig,
  beforePatch: () => Promise<void> = async () => {},
  prepareTransition: () => Promise<void> = async () => {},
): Promise<DevolucionStageResult> {
  const isExpected = (stage: { pipelineId: number | null; statusId: number | null }) =>
    stage.pipelineId === expected.pipelineId && stage.statusId === expected.stageId;
  const before = await getLeadStage(cfg, leadId);
  if (isExpected(before)) return 'etapa_confirmada_previa';
  // Los IDs de etapa no codifican el orden del embudo. Sólo una lista explícita
  // y configurada para este flujo puede autorizar el salto hacia devolución.
  // Esta validación debe ocurrir antes de preparar o compensar la casilla.
  if (before.pipelineId !== expected.pipelineId || !expected.sourceStageIds.includes(before.statusId ?? -1)) {
    throw new DevolucionStageError('LEAD_STAGE_SOURCE_NOT_ALLOWED', 'not_attempted');
  }
  // El checkbox se prepara y verifica antes de marcar el posible efecto remoto.
  // Un fallo aquí nunca puede mover la etapa.
  await prepareTransition();
  try {
    await beforePatch(); // persiste fencing antes de cualquier efecto remoto
    await updateLeadFields(cfg, leadId, [], { pipelineId: expected.pipelineId, statusId: expected.stageId });
  } catch (error) {
    // El apagado ocurrió antes de llamar a updateLeadFields: no hay PATCH que reconciliar
    // y el llamador debe retirar la autorización sin convertirlo en incertidumbre remota.
    if (error instanceof Error && (error.message === 'DEVOLUCION_CONTROL_REVOCADO' || error.message === 'OUTBOX_CLAIM_LOST_BEFORE_REMOTE')) throw error;
    // Una respuesta perdida puede haber aplicado el PATCH. Confirmar antes de decidir.
    let afterError;
    try { afterError = await getLeadStage(cfg, leadId); } catch {
      throw new DevolucionStageError('LEAD_STAGE_UNCERTAIN', 'uncertain');
    }
    if (isExpected(afterError)) return 'etapa_confirmada_post_patch';
    // Una respuesta HTTP 4xx confirma que Kommo rechazó la mutación. Sólo en
    // ese caso es seguro desautorizar el checkbox; timeout/red/5xx pueden
    // haber aplicado el PATCH aunque la lectura todavía no lo refleje.
    if (error instanceof KommoError && error.status >= 400 && error.status < 500) {
      throw new DevolucionStageError('LEAD_STAGE_PATCH_REJECTED', 'confirmed_failed');
    }
    throw new DevolucionStageError('LEAD_STAGE_UNCERTAIN', 'uncertain');
  }
  const after = await getLeadStage(cfg, leadId);
  if (isExpected(after)) return 'etapa_confirmada_post_patch';
  throw new DevolucionStageError('LEAD_STAGE_UNCERTAIN', 'uncertain');
}

export function parseDevolucionControl(raw: unknown): { enabled: boolean; cutoff: string | null; pipelineId: number | null; stageId: number | null; sourceStageIds: number[]; agradecimientoFieldId: number | null } {
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('control inválido');
    const n = (v: unknown): number | null => Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : null;
    const rawSourceStageIds: unknown[] = Array.isArray(value.stage_ids_origen_permitidos) ? value.stage_ids_origen_permitidos : [];
    const sourceStageIds: number[] = [...new Set<number>(rawSourceStageIds.map(n).filter((id: number | null): id is number => id !== null))];
    const cutoff = typeof value.cutoff_recepcion_final === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value.cutoff_recepcion_final) && Number.isFinite(Date.parse(value.cutoff_recepcion_final))
      ? value.cutoff_recepcion_final : null;
    return { enabled: value.habilitado === true, cutoff, pipelineId: n(value.pipeline_id), stageId: n(value.stage_id), sourceStageIds, agradecimientoFieldId: n(value.agradecimiento_field_id) };
  } catch { return { enabled: false, cutoff: null, pipelineId: null, stageId: null, sourceStageIds: [], agradecimientoFieldId: null }; }
}
