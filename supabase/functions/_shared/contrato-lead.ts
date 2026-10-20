// Lógica compartida: resolver (o crear) el contacto + lead de Kommo de un contrato.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  type KommoConfig,
  createLead,
  envNumber,
  findOrCreateContact,
  getLeadWithContacts,
  getLeadsDeContacto,
} from './kommo.ts';
import { clasificarLeadsAbiertos, conflictoContacto, evaluarLead, mensajeLeadInvalido } from './lead-vinculo.ts';

export interface ContratoContext {
  numeroContrato: string;
  clienteId: string | null;
  clienteNombre: string;
  clienteDni: string | null;
  clienteTelefono: string | null;
  total: number | null;
  disfraces: { sku: string; nombre: string; talla: string | null }[];
  fechaRecoge: string | null;
  fechaDevuelve: string | null;
  alquilerIds: string[];
}

export async function loadContratoContext(
  admin: SupabaseClient,
  numeroContrato: string,
): Promise<ContratoContext> {
  const { data, error } = await admin
    .from('alquileres')
    .select('id, cliente_id, total, fecha_recoge, fecha_devuelve, created_at, disfraces(sku, nombre, talla), clientes(id, nombre, dni, telefono, kommo_contact_id, kommo_lead_id)')
    .eq('numero_contrato', numeroContrato)
    .order('created_at', { ascending: true });
  if (error) throw error;
  if (!data || data.length === 0) throw new Error(`Contrato ${numeroContrato} no encontrado.`);

  const first: any = data[0];
  return {
    numeroContrato,
    clienteId: first.cliente_id ?? null,
    clienteNombre: first.clientes?.nombre ?? 'CLIENTE',
    clienteDni: first.clientes?.dni ?? null,
    clienteTelefono: first.clientes?.telefono ?? null,
    total: first.total ?? null,
    fechaRecoge: first.fecha_recoge ?? null,
    fechaDevuelve: first.fecha_devuelve ?? null,
    disfraces: data.map((r: any) => ({
      sku: r.disfraces?.sku ?? '—',
      nombre: r.disfraces?.nombre ?? '—',
      talla: r.disfraces?.talla ?? null,
    })),
    alquilerIds: data.map((r: any) => r.id),
  };
}

export interface ResolvedLead { contactId: number; leadId: number; created: boolean }

/** Reutiliza el lead del contrato entre los momentos ACEPTADO y RECIBÍ. */
export async function resolveLeadForContrato(
  admin: SupabaseClient,
  cfg: KommoConfig,
  ctx: ContratoContext,
): Promise<ResolvedLead> {
  // 1. ¿Ya existe un envío previo del mismo contrato con lead?
  const { data: previos, error: previosError } = await admin
    .from('kommo_envios')
    .select('kommo_contact_id, kommo_lead_id')
    .eq('numero_contrato', ctx.numeroContrato)
    .not('kommo_lead_id', 'is', null)
    .limit(1);
  if (previosError) throw new Error('No se pudo verificar el envío previo. No se creará otro Lead.');

  let cachedContactId: number | null = previos?.[0]?.kommo_contact_id ?? null;
  let cachedLeadId: number | null = previos?.[0]?.kommo_lead_id ?? null;

  // 2. Si la cola aún no tiene lead (el envío falló antes de completarse), se reutiliza el
  //    lead ya persistido en las filas de alquileres del MISMO contrato.
  if (!cachedLeadId) {
    const { data: filas, error: filasError } = await admin
      .from('alquileres')
      .select('kommo_lead_id')
      .eq('numero_contrato', ctx.numeroContrato)
      .not('kommo_lead_id', 'is', null);
    if (filasError) {
      throw new Error(
        `No se pudo verificar el lead previamente asociado al contrato ${ctx.numeroContrato} (error: ${filasError.message}). Por seguridad no se creará otro lead.`,
      );
    }
    const leadsUnicos = Array.from(
      new Set((filas ?? []).map((f: any) => Number(f.kommo_lead_id)).filter((n) => Number.isFinite(n) && n > 0)),
    );
    if (leadsUnicos.length > 1) {
      throw new Error(
        `Inconsistencia de datos: el contrato ${ctx.numeroContrato} tiene ${leadsUnicos.length} leads de Kommo distintos (${leadsUnicos.join(', ')}). Requiere revisión manual.`,
      );
    }
    if (leadsUnicos.length === 1) {
      cachedLeadId = Number(leadsUnicos[0]);
    }
  }
  // Nota: clientes.kommo_lead_id NO se usa como fallback (un cliente puede tener varios contratos).

  let clienteContactId: number | null = null;
  if (ctx.clienteId) {
    const { data: cli, error: clienteError } = await admin
      .from('clientes')
      .select('kommo_contact_id')
      .eq('id', ctx.clienteId)
      .maybeSingle();
    if (clienteError) throw new Error('No se pudo verificar la identidad del cliente. No se creará otro contacto.');
    clienteContactId = (cli as any)?.kommo_contact_id ?? null;
  }
  if (cachedContactId && clienteContactId && cachedContactId !== clienteContactId) {
    throw new Error('El Contacto del envío y el del cliente son distintos. Requiere revisión de identidad.');
  }
  if (!cachedContactId) cachedContactId = clienteContactId;

  // 3. RUTA A — hay un lead explícito/persistido: ESE lead y su contacto principal son la
  //    fuente de verdad del CRM. No se busca contacto por teléfono ni se crea nada.
  if (cachedLeadId) {
    let lead: unknown = null;
    try {
      lead = await getLeadWithContacts(cfg, cachedLeadId);
    } catch {
      lead = null;
    }
    const evaluacion = evaluarLead(lead, envNumber('KOMMO_PIPELINE_ID'));
    if (!evaluacion.valid) {
      throw new Error(
        `${mensajeLeadInvalido(evaluacion.reason, cachedLeadId)} (contrato ${ctx.numeroContrato}). Por seguridad no se creará otro lead ni otro contacto.`,
      );
    }
    const contactoLead = evaluacion.info.contact_id;
    const conflicto = conflictoContacto(clienteContactId, contactoLead, cachedLeadId);
    if (conflicto) throw new Error(`${conflicto} (contrato ${ctx.numeroContrato}).`);

    await persistIds(admin, ctx, contactoLead, cachedLeadId);
    return { contactId: contactoLead, leadId: cachedLeadId, created: false };
  }

  // 4. RUTA B — resolve identity and recheck open leads before any lead creation.
  const pipeline = envNumber('KOMMO_PIPELINE_ID');
  if (!pipeline) throw new Error('Embudo Kommo no configurado. No se creará un Lead ni Contacto.');
  const contactId = await findOrCreateContact(cfg, {
    nombre: ctx.clienteNombre,
    telefono: ctx.clienteTelefono,
    dni: ctx.clienteDni,
    cachedContactId,
  });

  // Persist contact first, so a later failed lead creation reuses this identity.
  if (ctx.clienteId) {
    const { error } = await admin.from('clientes').update({ kommo_contact_id: contactId }).eq('id', ctx.clienteId);
    if (error) throw new Error('No se pudo guardar el Contacto identificado; no se creará el Lead.');
  }
  const abiertos = clasificarLeadsAbiertos(await getLeadsDeContacto(cfg, contactId), pipeline);
  if (abiertos.tipo === 'varios') {
    throw new Error('Este cliente tiene varios Leads abiertos en Kommo. Selecciona el Lead correspondiente antes de confirmar el alquiler.');
  }
  if (abiertos.tipo === 'unico') {
    const selected = abiertos.candidatos[0].lead_id;
    const evaluation = evaluarLead(await getLeadWithContacts(cfg, selected), pipeline);
    if (!evaluation.valid || evaluation.info.contact_id !== contactId) {
      throw new Error('El Lead abierto no tiene un Contacto principal compatible. Requiere revisión.');
    }
    await persistIds(admin, ctx, contactId, selected);
    return { contactId, leadId: selected, created: false };
  }

  const nombreLead = `Contrato N° ${ctx.numeroContrato} — ${ctx.clienteNombre}`;
  // Sin status inicial: Kommo usa el estado por defecto del pipeline y las etapas por
  // evento (KOMMO_STAGE_ACEPTADO_ID / KOMMO_STAGE_ENTREGADO_ID) mueven el lead después.
  const leadId = await createLead(cfg, {
    contactId,
    name: nombreLead,
    price: ctx.total,
    pipelineId: envNumber('KOMMO_PIPELINE_ID'),
  });


  await persistIds(admin, ctx, contactId, leadId);
  return { contactId, leadId, created: true };
}

async function persistIds(
  admin: SupabaseClient,
  ctx: ContratoContext,
  contactId: number,
  leadId: number,
): Promise<void> {
  if (ctx.clienteId) {
    const { error } = await admin
      .from('clientes')
      .update({ kommo_contact_id: contactId, kommo_lead_id: leadId })
      .eq('id', ctx.clienteId);
    if (error) throw new Error('No se pudo guardar la identidad CRM del contrato.');
  }
  if (ctx.alquilerIds.length) {
    const { error } = await admin.from('alquileres').update({ kommo_lead_id: leadId }).in('id', ctx.alquilerIds);
    if (error) throw new Error('No se pudo guardar el Lead del contrato.');
  }
}

export function buildResumenContrato(ctx: ContratoContext, tipo: 'ACEPTADO' | 'RECIBI'): string {
  const fmt = (d: string | null) =>
    d ? new Date(d).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' }) : '—';
  const items = ctx.disfraces
    .map((d, i) => `${i + 1}. ${d.sku} — ${d.nombre}${d.talla ? ` (Talla ${d.talla})` : ''}`)
    .join('\n');
  const titulo = tipo === 'ACEPTADO'
    ? 'Contrato aceptado y firmado por el cliente'
    : 'Entrega confirmada (firma RECIBÍ)';
  return [
    titulo,
    `N° de contrato: ${ctx.numeroContrato}`,
    `Cliente: ${ctx.clienteNombre}${ctx.clienteDni ? ` (DNI ${ctx.clienteDni})` : ''}`,
    `Recoge: ${fmt(ctx.fechaRecoge)}  |  Devuelve: ${fmt(ctx.fechaDevuelve)}`,
    ctx.total != null ? `Total: S/ ${Number(ctx.total).toFixed(2)}` : null,
    '',
    `Disfraces (${ctx.disfraces.length}):`,
    items,
  ].filter(Boolean).join('\n');
}
