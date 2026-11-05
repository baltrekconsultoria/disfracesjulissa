import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { authorize, isAdminRequest } from '../_shared/authorize.ts';
import { cronAutorizado } from '../_shared/automatico-inbound.ts';
import { getKommoConfig, getLeadCheckboxValue, getLeadStage, updateLeadFields } from '../_shared/kommo.ts';
import { confirmarEtapaDevolucion, DevolucionStageError, parseDevolucionControl } from '../_shared/devolucion-kommo.ts';
import { isDiagnostic, diagnosticResponse, logBoot } from '../_shared/build-info.ts';

const BUILD = logBoot('kommo-process-devoluciones');
const json = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const db = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
type SchedulerLease = { owner: string; runId: string };

function schedulerEnabled(raw: unknown): boolean {
  try { const v = typeof raw === 'string' ? JSON.parse(raw) : raw; return Boolean(v && typeof v === 'object' && !Array.isArray(v) && v.habilitado === true); } catch { return false; }
}
async function fencedUpdate(admin: any, row: any, patch: Record<string, unknown>, states: string[]) {
  const r = await admin.from('kommo_devolucion_outbox').update(patch).eq('id', row.id).eq('claim_token', row.claim_token).eq('claim_generation', row.claim_generation).in('estado', states).select('id').maybeSingle();
  if (r.error || !r.data) throw new Error('OUTBOX_FENCE_PERSIST_FAILED');
}
async function vinculoVigente(admin: any, row: any) {
  const [a, e] = await Promise.all([admin.from('alquileres').select('numero_contrato').eq('kommo_lead_id', row.kommo_lead_id).neq('estado', 'anulado'), admin.from('kommo_envios').select('numero_contrato').eq('kommo_lead_id', row.kommo_lead_id)]);
  if (a.error || e.error) return false;
  const ns = new Set([...(a.data ?? []), ...(e.data ?? [])].map((x: any) => String(x.numero_contrato)));
  return ns.size === 1 && ns.has(row.numero_contrato) && (a.data ?? []).length > 0;
}
async function clearConfirmedAuthorization(cfg: ReturnType<typeof getKommoConfig>, leadId: number, fieldId: number) {
  await updateLeadFields(cfg, leadId, [{ field_id: fieldId, value: false }]);
  if (await getLeadCheckboxValue(cfg, leadId, fieldId) !== false) throw new Error('KOMMO_AGRADECIMIENTO_ROLLBACK_NOT_CONFIRMED');
}

async function processOne(admin: any, c: ReturnType<typeof parseDevolucionControl>): Promise<Response> {
  await admin.rpc('recuperar_claims_devolucion', { p_before: new Date(Date.now() - 600000).toISOString() });
  const pending = await admin.from('kommo_devolucion_outbox').select('*').eq('estado', 'verificacion_pendiente').gte('recepcion_final_at', c.cutoff!).order('updated_at').limit(1).maybeSingle();
  if (pending.data) {
    const stage = await getLeadStage(getKommoConfig(), Number(pending.data.kommo_lead_id)); const ok = stage.pipelineId === c.pipelineId && stage.statusId === c.stageId;
    const r = await admin.from('kommo_devolucion_outbox').update({ estado: ok ? 'etapa_confirmada' : 'revision_manual', procesado_at: ok ? new Date().toISOString() : null, resultado: ok ? { kommo: { etapa: 'etapa_confirmada_reconciliada', autorizacion: 'no_confirmada' }, whatsapp: { estado: 'no_confirmado' } } : {}, ultimo_error_codigo: ok ? null : 'REMOTE_EFFECT_UNCERTAIN' }).eq('id', pending.data.id).eq('estado', 'verificacion_pendiente').select('id').maybeSingle();
    return r.error || !r.data ? json(500, { success: false, message: 'No se pudo persistir reconciliación.' }) : json(200, { success: true, processed: ok ? 1 : 0, reconciled: true });
  }
  const token = crypto.randomUUID(); const claim = await admin.rpc('claim_kommo_devolucion_outbox', { p_owner: crypto.randomUUID(), p_token: token, p_cutoff: c.cutoff }).maybeSingle();
  if (claim.error) return json(500, { success: false, message: 'No se pudo reclamar la cola.' });
  const row: any = claim.data ? { ...claim.data, claim_token: token } : null;
  if (!row) return json(200, { success: true, processed: 0, enabled: true });
  let stageAttemptStarted = false;
  try {
    if (!await vinculoVigente(admin, row)) { await fencedUpdate(admin, row, { estado: 'revision_manual', ultimo_error_codigo: 'LEAD_CONTRACT_AMBIGUOUS' }, ['procesando']); return json(200, { success: true, processed: 0, review: true }); }
    const cfg = getKommoConfig(), leadId = Number(row.kommo_lead_id);
    const result = await confirmarEtapaDevolucion(cfg, leadId, { pipelineId: c.pipelineId!, stageId: c.stageId!, sourceStageIds: c.sourceStageIds }, async () => { await fencedUpdate(admin, row, { estado: 'verificacion_pendiente', claim_phase: 'remote_attempted' }, ['procesando']); stageAttemptStarted = true; }, async () => {
      await clearConfirmedAuthorization(cfg, leadId, c.agradecimientoFieldId!);
      await updateLeadFields(cfg, leadId, [{ field_id: c.agradecimientoFieldId!, value: true }]);
      if (await getLeadCheckboxValue(cfg, leadId, c.agradecimientoFieldId!) !== true) throw new Error('KOMMO_AGRADECIMIENTO_AUTH_NOT_CONFIRMED');
    });
    const autorizacion = result === 'etapa_confirmada_previa' ? 'no_modificada_etapa_previa' : 'reset_y_confirmada';
    await fencedUpdate(admin, row, { estado: 'etapa_confirmada', procesado_at: new Date().toISOString(), resultado: { kommo: { etapa: result, autorizacion }, whatsapp: { estado: 'no_confirmado' } }, ultimo_error: null, ultimo_error_codigo: null }, ['verificacion_pendiente']);
    return json(200, { success: true, processed: 1, enabled: true });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'KOMMO_UNKNOWN'; console.error(JSON.stringify({ evt: 'kommo_devolucion_process_error', code }));
    // Una etapa de origen no autorizada no ha producido efecto remoto. Se deja
    // el caso para revisión sin preparar, compensar ni cambiar la casilla.
    if (error instanceof DevolucionStageError && error.patch === 'not_attempted') {
      try { await fencedUpdate(admin, row, { estado: 'revision_manual', claim_phase: 'ninguna', ultimo_error_codigo: error.code, ultimo_error: error.code }, ['procesando']); }
      catch { /* fenced state remains fail-closed */ }
      return json(200, { success: true, processed: 0, review: true });
    }
    // Antes del fence remoto no existe PATCH de etapa posible. Incluso si el
    // fallo ocurrió leyendo el checkbox, se compensa y verifica para que no
    // sobreviva una autorización aislada.
    if (!stageAttemptStarted) {
      try { await clearConfirmedAuthorization(getKommoConfig(), Number(row.kommo_lead_id), c.agradecimientoFieldId!); await fencedUpdate(admin, row, { estado: 'error', claim_phase: 'ninguna', ultimo_error_codigo: code, ultimo_error: code }, ['procesando']); }
      catch (rollbackError) { const rollbackCode = rollbackError instanceof Error ? rollbackError.message : 'KOMMO_AGRADECIMIENTO_ROLLBACK_NOT_CONFIRMED'; try { await fencedUpdate(admin, row, { estado: 'revision_manual', ultimo_error_codigo: rollbackCode, ultimo_error: rollbackCode }, ['procesando']); } catch { /* fenced state remains fail-closed */ } }
      return json(500, { success: false, message: 'No hubo movimiento de etapa; autorización revertida o aislada para revisión.' });
    }
    if (code === 'OUTBOX_FENCE_PERSIST_FAILED') return json(500, { success: false, message: 'Persistencia fenced incierta; requiere reconciliación.' });
    if (error instanceof DevolucionStageError && error.patch === 'confirmed_failed') {
      try { await clearConfirmedAuthorization(getKommoConfig(), Number(row.kommo_lead_id), c.agradecimientoFieldId!); await fencedUpdate(admin, row, { estado: 'error', claim_phase: 'ninguna', ultimo_error_codigo: error.code, ultimo_error: error.code }, ['verificacion_pendiente']); }
      catch (rollbackError) { const rollbackCode = rollbackError instanceof Error ? rollbackError.message : 'KOMMO_AGRADECIMIENTO_ROLLBACK_NOT_CONFIRMED'; try { await fencedUpdate(admin, row, { estado: 'revision_manual', ultimo_error_codigo: rollbackCode, ultimo_error: rollbackCode }, ['verificacion_pendiente']); } catch { /* fenced state remains fail-closed */ } }
      return json(500, { success: false, message: 'La etapa fue rechazada; autorización revertida o aislada para revisión.' });
    }
    // PATCH incierto: el claim remoto queda retenido; otro worker sólo podrá reconciliar mediante GET.
    try { await fencedUpdate(admin, row, { estado: 'verificacion_pendiente', ultimo_error_codigo: code, ultimo_error: code }, ['verificacion_pendiente']); } catch { /* response remains fail-closed */ }
    return json(500, { success: false, message: 'Procesamiento no confirmado; se reconciliará sin repetir el PATCH.' });
  }
}

export async function handleKommoProcessDevoluciones(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders }); if (isDiagnostic(req)) return await diagnosticResponse(req, BUILD, corsHeaders, isAdminRequest); if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });
  const internalAdmin = db(), automatico = await cronAutorizado(internalAdmin, req.headers.get('x-cron-token') ?? ''); const auth = automatico ? { ok: true, status: 200, admin: internalAdmin } : await authorize(req, 'alquileres', 'write');
  if (!auth.ok || !auth.admin) return json(auth.status, { success: false, message: auth.message }); const admin = auth.admin;
  let config: any; try { config = await admin.from('app_internal_config').select('key,value').in('key', ['kommo_devolucion_automatica', 'kommo_devolucion_scheduler']); } catch { return json(503, { success: false, message: 'Configuración de devoluciones no disponible.' }); }
  if (config.error) return json(503, { success: false, message: 'Configuración de devoluciones no disponible.' });
  const values = new Map((config.data ?? []).map((x: any) => [x.key, x.value])); const c = parseDevolucionControl(values.get('kommo_devolucion_automatica') ?? null), scheduler = schedulerEnabled(values.get('kommo_devolucion_scheduler') ?? null);
  if (!c.enabled) return json(200, { success: true, processed: 0, enabled: false }); if (!c.cutoff || !c.pipelineId || !c.stageId || !c.sourceStageIds.length || !c.agradecimientoFieldId) return json(503, { success: false, message: 'Configuración de devoluciones incompleta.' }); if (automatico && !scheduler) return json(200, { success: true, processed: 0, enabled: true, scheduler: 'disabled' });
  let lease: SchedulerLease | null = null;
  if (scheduler) { const owner = crypto.randomUUID(), started = await admin.rpc('iniciar_kommo_devolucion_scheduler_run', { p_owner: owner }).maybeSingle(); const run = started.data as { run_id?: string } | null; if (started.error) return json(503, { success: false, message: 'No se pudo adquirir el scheduler.' }); if (!run?.run_id) return json(200, { success: true, processed: 0, scheduler: 'busy' }); lease = { owner, runId: String(run.run_id) }; }
  let response: Response | undefined;
  try { response = await processOne(admin, c); return response; } catch (error) { console.error(JSON.stringify({ evt: 'kommo_devolucion_unhandled', code: error instanceof Error ? error.message : 'UNKNOWN' })); response = json(500, { success: false, message: 'Procesamiento no confirmado.' }); return response; } finally {
    if (lease) { const final = await admin.rpc('finalizar_kommo_devolucion_scheduler_run', { p_run: lease.runId, p_owner: lease.owner, p_estado: response?.status && response.status < 500 ? 'completado' : 'error', p_detalle: { http_status: response?.status ?? 500, automatico } }); if (final.error || final.data !== true) console.error(JSON.stringify({ evt: 'kommo_devolucion_scheduler_finalize_failed', run_id: lease.runId })); }
  }
}
if (Deno.env.get('EDGE_FUNCTION_TEST') !== '1') Deno.serve(handleKommoProcessDevoluciones);
