/**
 * Ocupación contractual de Leads (Fase 2F-4G).
 * Un Lead ya asociado inequívocamente a OTRO contrato (localmente en alquileres /
 * kommo_envios, o remotamente por la referencia contractual) nunca es candidato
 * automático para el contrato actual. Se conserva intacto y no se sobrescribe.
 */

export interface AsociacionLocal { lead_id: number; numero_contrato: string }

export type FiltroOcupacion =
  | { tipo: 'ok'; libres: any[]; ocupados: { lead_id: number; contratos: string[] }[] }
  | { tipo: 'conflicto'; lead_id: number; mensaje: string };

/**
 * Puro. `contratoActual` null = detección previa a crear el contrato (todo Lead con
 * referencia o asociación local se considera ocupado).
 */
export function filtrarLeadsOcupados(
  leads: any[],
  contratoActual: string | null,
  referencia: (lead: any) => string | null,
  asociaciones: AsociacionLocal[],
): FiltroOcupacion {
  const libres: any[] = [];
  const ocupados: { lead_id: number; contratos: string[] }[] = [];
  for (const lead of Array.isArray(leads) ? leads : []) {
    const id = Number(lead?.id);
    const ref = referencia(lead);
    const locales = new Set(asociaciones.filter((a) => a.lead_id === id && a.numero_contrato).map((a) => a.numero_contrato));
    const propio = contratoActual != null && locales.has(contratoActual);
    const otros = [...locales].filter((n) => n !== contratoActual);
    if (propio && otros.length) {
      return { tipo: 'conflicto', lead_id: id, mensaje: `Asociaciones contradictorias: el Lead #${id} figura en ${contratoActual} y en ${otros.join(', ')}. No se continuó.` };
    }
    if (ref && otros.length && otros.some((n) => n !== ref)) {
      return { tipo: 'conflicto', lead_id: id, mensaje: `Asociaciones contradictorias: el Lead #${id} tiene la referencia ${ref} pero figura localmente en ${otros.join(', ')}. No se continuó.` };
    }
    if (ref && contratoActual != null && ref !== contratoActual && propio) {
      return { tipo: 'conflicto', lead_id: id, mensaje: `Asociaciones contradictorias: el Lead #${id} tiene la referencia ${ref} pero figura localmente en ${contratoActual}. No se continuó.` };
    }
    const ajeno = (ref && ref !== contratoActual) || otros.length > 0;
    if (ajeno) {
      ocupados.push({ lead_id: id, contratos: [...new Set([...(ref && ref !== contratoActual ? [ref] : []), ...otros])].sort() });
      continue;
    }
    libres.push(lead);
  }
  return { tipo: 'ok', libres, ocupados };
}

/** Lee asociaciones locales de esos Leads en alquileres y kommo_envios (solo lectura). */
export async function cargarAsociacionesLocales(admin: any, leadIds: number[]): Promise<AsociacionLocal[]> {
  const ids = [...new Set(leadIds.filter((n) => Number.isSafeInteger(n) && n > 0))];
  if (!ids.length) return [];
  const out: AsociacionLocal[] = [];
  for (const table of ['alquileres', 'kommo_envios']) {
    const { data, error } = await admin.from(table).select('numero_contrato, kommo_lead_id').in('kommo_lead_id', ids);
    if (error) throw new Error('No se pudo verificar la asociación contractual de los Leads.');
    for (const r of (data ?? []) as any[]) {
      const lead = Number(r?.kommo_lead_id);
      if (r?.numero_contrato && ids.includes(lead)) out.push({ lead_id: lead, numero_contrato: String(r.numero_contrato) });
    }
  }
  return out;
}
