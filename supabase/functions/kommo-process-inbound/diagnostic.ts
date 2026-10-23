import { leerModoPiloto, eventoReclamable, altaPermitida } from '../_shared/piloto-inbound.ts';
import { altaAutomaticaActiva } from '../_shared/inbound.ts';

const LEAD_SUPERVISADO = 64623249;

/** Operational states only; never returns environment values or CRM identities. */
export function pilotDiagnostic(activo: string | undefined, lead: string | undefined, alta: string | undefined) {
  const modo = leerModoPiloto(activo, lead);
  const configurado = leerModoPiloto('true', lead);
  const coincide = configurado.modo === 'piloto' && configurado.leadId === LEAD_SUPERVISADO;
  return {
    modo: modo.modo,
    aislamiento_activo: modo.modo === 'piloto',
    lead_supervisado_coincide: coincide,
    alta_automatica_habilitada: altaAutomaticaActiva(alta),
    procesamiento_piloto_permitido: modo.modo === 'piloto' && eventoReclamable(modo, LEAD_SUPERVISADO),
    alta_para_lead_supervisado_permitida: altaPermitida(modo, alta, LEAD_SUPERVISADO, LEAD_SUPERVISADO),
  };
}

/** Authorization precedes configuration reads; no business-table or remote capabilities. */
export async function inboundDiagnosticResponse(
  req: Request,
  build: Record<string, string>,
  headers: Record<string, string>,
  authorizeAdmin: (req: Request) => Promise<boolean>,
  readEnv: (name: string) => string | undefined,
): Promise<Response> {
  const h = { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (!(await authorizeAdmin(req))) {
    return new Response(JSON.stringify({ error: 'No autorizado.' }), { status: 403, headers: h });
  }
  const piloto = pilotDiagnostic(
    readEnv('KOMMO_INBOUND_PILOTO_ACTIVO'),
    readEnv('KOMMO_INBOUND_PILOTO_LEAD_ID'),
    readEnv('KOMMO_INBOUND_ALTA_AUTOMATICA'),
  );
  return new Response(JSON.stringify({ diagnostic: true, build, piloto }), { status: 200, headers: h });
}