import {
  parseControlPiloto,
  controlPermiteEvento,
  controlPermiteAlta,
} from '../_shared/piloto-inbound.ts';

const LEAD_SUPERVISADO = 64623249;
const EVENTO_SUPERVISADO = '5258b262-badc-46e5-adeb-556d942de840';

/** Operational states only; never returns configuration values or CRM identities. */
export function pilotDiagnostic(rawControl: unknown, ahora: Date) {
  const control = parseControlPiloto(rawControl, ahora);
  let consumed = false;
  try {
    const row = typeof rawControl === 'string' ? JSON.parse(rawControl) : rawControl;
    consumed = Boolean(row && typeof row === 'object' && 'consumida_at' in row && row.consumida_at != null);
  } catch { /* unknown state is never authorization */ }
  const autorizacion = control.modo === 'piloto'
    ? 'vigente'
    : control.motivo === 'sin_registro' ? 'ausente'
    : control.motivo === 'expirada' ? 'vencida'
    : control.motivo === 'consumida' ? 'consumida'
    : control.motivo === 'deshabilitado' ? 'apagada'
    : 'invalida';
  return {
    modo: control.modo,
    autorizacion,
    lead_supervisado_coincide: control.modo === 'piloto' && control.leadId === LEAD_SUPERVISADO,
    evento_supervisado_coincide: control.modo === 'piloto' && control.eventoId === EVENTO_SUPERVISADO,
    procesamiento_piloto_permitido: controlPermiteEvento(control, LEAD_SUPERVISADO, EVENTO_SUPERVISADO),
    alta_para_lead_supervisado_permitida: controlPermiteAlta(control, LEAD_SUPERVISADO, EVENTO_SUPERVISADO, LEAD_SUPERVISADO),
    consumida: consumed,
  };
}

/**
 * Authorization precedes the control read; the control comes from PostgreSQL
 * (service-only table). Read-only: no writes, no remote calls.
 */
export async function inboundDiagnosticResponse(
  req: Request,
  build: Record<string, string>,
  headers: Record<string, string>,
  authorizeAdmin: (req: Request) => Promise<boolean>,
  loadControl: () => Promise<{ raw: unknown } | { error: string }>,
): Promise<Response> {
  const h = { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (!(await authorizeAdmin(req))) {
    return new Response(JSON.stringify({ error: 'No autorizado.' }), { status: 403, headers: h });
  }
  const loaded = await loadControl();
  const piloto = 'error' in loaded
    ? {
        modo: 'apagado',
        autorizacion: 'error_lectura',
        lead_supervisado_coincide: false,
        evento_supervisado_coincide: false,
        procesamiento_piloto_permitido: false,
        alta_para_lead_supervisado_permitida: false,
        consumida: false,
      }
    : pilotDiagnostic(loaded.raw, new Date());
  return new Response(JSON.stringify({ diagnostic: true, build, piloto }), { status: 200, headers: h });
}
