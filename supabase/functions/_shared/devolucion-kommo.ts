import { getLeadStage, KommoError, updateLeadFields, type KommoConfig } from './kommo.ts';

export type DevolucionStageConfig = { pipelineId: number; stageId: number };
export type DevolucionStageResult = 'etapa_confirmada_previa' | 'etapa_confirmada_post_patch';

/** A confirmed 4xx is safe to compensate; a lost/5xx PATCH is not. */
export class DevolucionStageError extends Error {
  constructor(
    readonly code: 'LEAD_STAGE_PATCH_REJECTED' | 'LEAD_STAGE_UNCERTAIN',
    readonly patch: 'confirmed_failed' | 'uncertain',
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
  if (before.pipelineId !== expected.pipelineId) {
    throw new Error('LEAD_PIPELINE_MISMATCH');
  }
  // El checkbox se prepara y verifica antes de marcar el posible efecto remoto.
  // Un fallo aquí nunca puede mover la etapa.
  await prepareTransition();
  try {
    await beforePatch(); // persiste fencing antes de cualquier efecto remoto
    await updateLeadFields(cfg, leadId, [], { pipelineId: expected.pipelineId, statusId: expected.stageId });
  } catch (error) {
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

export function parseDevolucionControl(raw: unknown): { enabled: boolean; cutoff: string | null; pipelineId: number | null; stageId: number | null; agradecimientoFieldId: number | null } {
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('control inválido');
    const n = (v: unknown) => Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : null;
    const cutoff = typeof value.cutoff_recepcion_final === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value.cutoff_recepcion_final) && Number.isFinite(Date.parse(value.cutoff_recepcion_final))
      ? value.cutoff_recepcion_final : null;
    return { enabled: value.habilitado === true, cutoff, pipelineId: n(value.pipeline_id), stageId: n(value.stage_id), agradecimientoFieldId: n(value.agradecimiento_field_id) };
  } catch { return { enabled: false, cutoff: null, pipelineId: null, stageId: null, agradecimientoFieldId: null }; }
}
