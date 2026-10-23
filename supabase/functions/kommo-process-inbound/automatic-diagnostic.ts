import { CLAVE_AUTOMATICO, CLAVE_ULTIMA, CLAVE_WORKER, parseAutomatico, elegibleAutomatico } from '../_shared/automatico-inbound.ts';

// Admin-first, read-only, paginated counts. No identities or control secrets returned.
export async function automaticDiagnosticResponse(req: Request, db: any, build: Record<string, string>, headers: Record<string, string>, isAdmin: (req: Request) => Promise<boolean>) {
  const h = { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (!await isAdmin(req)) return new Response(JSON.stringify({ error: 'No autorizado.' }), { status: 403, headers: h });
  try {
    const read = await db.from('app_internal_config').select('key,value').in('key', [CLAVE_AUTOMATICO, CLAVE_ULTIMA, CLAVE_WORKER]);
    if (read.error) throw new Error('read');
    const value = (key: string) => read.data?.find((r: any) => r.key === key)?.value;
    const c = parseAutomatico(value(CLAVE_AUTOMATICO));
    const counts = { pendientes_elegibles: 0, procesados: 0, errores: 0, reintentos: 0, excluidos_fecha: 0, excluidos_etapa: 0, requiere_revision: 0, posibles_duplicados: 0, colgados: 0 };
    for (let offset = 0; ; offset += 1000) {
      const r = await db.from('kommo_eventos_inbound').select('id,kommo_lead_id,created_at,pipeline_id,status_id,estado,intentos,reintentable,proximo_intento_at').order('id').range(offset, offset + 999);
      if (r.error) throw new Error('read');
      for (const e of r.data ?? []) {
        if (!c.activo || Date.parse(e.created_at) <= Date.parse(c.inicioAt)) { counts.excluidos_fecha++; continue; }
        if (e.pipeline_id !== 12309759 || e.status_id !== 110350100 || (c.leadsQA && !c.leadsQA.includes(e.kommo_lead_id))) { counts.excluidos_etapa++; continue; }
        if (elegibleAutomatico(c, e)) counts.pendientes_elegibles++;
        if (e.estado === 'procesado') counts.procesados++;
        if (e.estado === 'error') { counts.errores++; if (e.reintentable) counts.reintentos++; }
        if (e.estado === 'procesando') counts.colgados++;
      }
      if ((r.data?.length ?? 0) < 1000) break;
    }
    // Scope review counts to post-cutoff eligible Leads via event ids, never historical prereservas.
    const last = value(CLAVE_ULTIMA) ? JSON.parse(value(CLAVE_ULTIMA)) : null;
    counts.requiere_revision = last?.resultados?.filter((r: any) => r.revision).length ?? 0;
    counts.posibles_duplicados = last?.resultados?.filter((r: any) => r.duplicado).length ?? 0;
    let row: any = null;
    try { row = JSON.parse(value(CLAVE_AUTOMATICO) ?? 'null'); } catch { /* closed */ }
    return new Response(JSON.stringify({ diagnostic: true, build, automatizacion: {
      habilitada: c.activo, estado: c.activo ? 'ON' : 'OFF', motivo: 'motivo' in c ? c.motivo : 'vigente',
      inicio_at: typeof row?.inicio_at === 'string' && Number.isFinite(Date.parse(row.inicio_at)) ? row.inicio_at : null,
      worker_ocupado: Boolean(value(CLAVE_WORKER)), ultima_ejecucion: last ? { inicio: last.inicio, fin: last.fin, http: last.http, procesados: last.procesados } : null,
      conteos: counts, alcance_revision_duplicados: 'ultima_ejecucion',
    } }), { status: 200, headers: h });
  } catch { return new Response(JSON.stringify({ diagnostic: true, build, automatizacion: { estado: 'OFF', habilitada: false, motivo: 'error_lectura', conteos: null } }), { status: 503, headers: h }); }
}