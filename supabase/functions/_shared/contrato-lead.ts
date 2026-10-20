import { persistContactIdCas } from './contact-cas.ts';
import { withCrmClaim } from './crm-claim.ts';
import { contractReference, findContractReference } from './lead-reference.ts';
// Lógica compartida: resolver (o crear) el contacto + lead de Kommo de un contrato.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  type KommoConfig,
  envNumber,
  findOrCreateContact,
  getLeadWithContacts,
  getLeadsDeContacto,
  resolveKommoContact,
  KommoError,
  getContactLeadsPaginated,
  createLead,
  uncertainCreation,
  creationUncertain,
  CREATION_RECHECK_MS,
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
  return withCrmClaim(admin, ctx.clienteId, ctx.numeroContrato,
    (markRemoteEffect) => resolveClaimedLead(admin, cfg, ctx, markRemoteEffect),
    () => recoverProtectedLead(admin, cfg, ctx));
}

async function reuseReference(admin: SupabaseClient, cfg: KommoConfig, ctx: ContratoContext, contactId: number, leadId: number): Promise<ResolvedLead> {
  const lead = await getLeadWithContacts(cfg, leadId);
  const evaluation = evaluarLead(lead, envNumber('KOMMO_PIPELINE_ID'));
  const field = envNumber('KOMMO_FIELD_CONTRATO');
  if (!evaluation.valid || evaluation.info.contact_id !== contactId || !field || contractReference(lead, field) !== ctx.numeroContrato) {
    throw new KommoError('El Lead recuperado no tiene identidad o referencia contractual compatible.', 0, false);
  }
  await assertLeadNotAssigned(admin, ctx, leadId);
  await persistIds(admin, ctx, contactId, leadId);
  return { contactId, leadId, created: false };
}

/** Busy/retained claim: only remote reads and idempotent local persistence, never CRM creation. */
async function recoverProtectedLead(admin: SupabaseClient, cfg: KommoConfig, ctx: ContratoContext): Promise<ResolvedLead> {
  const pipeline = envNumber('KOMMO_PIPELINE_ID');
  const field = envNumber('KOMMO_FIELD_CONTRATO');
  if (!ctx.clienteId || !pipeline || !field) throw creationUncertain();
  for (let attempt = 0; attempt < 3; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, CREATION_RECHECK_MS));
    const { data, error } = await admin.from('clientes').select('kommo_contact_id').eq('id', ctx.clienteId).maybeSingle();
    if (error) throw creationUncertain();
    const contactId = Number(data?.kommo_contact_id);
    if (!Number.isSafeInteger(contactId) || contactId <= 0) continue;
    await resolveKommoContact(cfg, { kommo_contact_id: contactId });
    const found = findContractReference(await getContactLeadsPaginated(cfg, contactId), pipeline, field, ctx.numeroContrato);
    if (found) return reuseReference(admin, cfg, ctx, contactId, found);
  }
  throw creationUncertain();
}

async function resolveClaimedLead(admin: SupabaseClient, cfg: KommoConfig, ctx: ContratoContext, markRemoteEffect: () => void): Promise<ResolvedLead> {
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
    } catch (error) {
      if (!(error instanceof KommoError) || error.status !== 404) throw error;
    }
    const evaluacion = evaluarLead(lead, envNumber('KOMMO_PIPELINE_ID'));
    if (!evaluacion.valid) {
      throw new Error(
        `${mensajeLeadInvalido(evaluacion.reason, cachedLeadId)} (contrato ${ctx.numeroContrato}). Por seguridad no se creará otro lead ni otro contacto.`,
      );
    }
    const contactoLead = evaluacion.info.contact_id;
    const referenceField = envNumber('KOMMO_FIELD_CONTRATO');
    if (referenceField) {
      const reference = contractReference(lead, referenceField);
      if (reference && reference !== ctx.numeroContrato) {
        console.warn('Lead preexistente con referencia contractual distinta; se conserva sin sobrescribir.', { leadId: cachedLeadId });
      }
    }
    if (cachedContactId && Number(cachedContactId) !== contactoLead) {
      throw new Error('El Contacto del envío y el del Lead son distintos. No se sobrescribirá la identidad.');
    }
    if (!clienteContactId) {
      const identity = await resolveKommoContact(cfg, { dni: ctx.clienteDni, telefono: ctx.clienteTelefono });
      if (identity.tipo !== 'unico' || identity.contact_id !== contactoLead) {
        throw new Error('La identidad del cliente no es inequívocamente compatible con el Contacto del Lead.');
      }
    }
    const conflicto = conflictoContacto(clienteContactId, contactoLead, cachedLeadId);
    if (conflicto) throw new Error(`${conflicto} (contrato ${ctx.numeroContrato}).`);

    await assertLeadNotAssigned(admin, ctx, cachedLeadId);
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
    onCreationAttempt: markRemoteEffect,
  });

  // Persist contact first, so a later failed lead creation reuses this identity.
  if (ctx.clienteId) {
    await persistContactIdCas(admin, ctx.clienteId, contactId);
  }
  const referenceField = envNumber('KOMMO_FIELD_CONTRATO');
  if (!referenceField || !Number.isSafeInteger(referenceField)) throw new KommoError('Falta configurar la referencia contractual de Kommo.', 0, false);
  const leads = await getContactLeadsPaginated(cfg, contactId);
  const found = findContractReference(leads, pipeline, referenceField, ctx.numeroContrato);
  if (found) return reuseReference(admin, cfg, ctx, contactId, found);
  // A Lead tagged for another contract is not an automatic candidate for this one.
  const abiertos = clasificarLeadsAbiertos(leads.filter((lead) => !contractReference(lead, referenceField)), pipeline);
  if (abiertos.tipo === 'varios') {
    throw new Error('Este cliente tiene varios Leads abiertos en Kommo. Selecciona el Lead correspondiente antes de confirmar el alquiler.');
  }
  if (abiertos.tipo === 'unico') {
    const selected = abiertos.candidatos[0].lead_id;
    const evaluation = evaluarLead(await getLeadWithContacts(cfg, selected), pipeline);
    if (!evaluation.valid || evaluation.info.contact_id !== contactId) {
      throw new Error('El Lead abierto no tiene un Contacto principal compatible. Requiere revisión.');
    }
    await assertLeadNotAssigned(admin, ctx, selected);
    await persistIds(admin, ctx, contactId, selected);
    return { contactId, leadId: selected, created: false };
  }

  let leadId: number;
  try {
    markRemoteEffect();
    leadId = await createLead(cfg, {
      contactId, pipelineId: pipeline, price: ctx.total,
      name: `Contrato N° ${ctx.numeroContrato} — ${ctx.clienteNombre}`,
      customFields: [{ field_id: referenceField, value: ctx.numeroContrato }],
    });
  } catch (error) {
    if (!uncertainCreation(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, CREATION_RECHECK_MS));
    let recovered: number | null;
    try {
      recovered = findContractReference(await getContactLeadsPaginated(cfg, contactId), pipeline, referenceField, ctx.numeroContrato);
    } catch (readError) {
      if (readError instanceof KommoError && !readError.retryable) throw Object.assign(readError, { uncertain: true });
      throw creationUncertain();
    }
    if (!recovered) throw creationUncertain();
    return reuseReference(admin, cfg, ctx, contactId, recovered);
  }
  await reuseReference(admin, cfg, ctx, contactId, leadId);
  return { contactId, leadId, created: true };
}

async function assertLeadNotAssigned(admin: SupabaseClient, ctx: ContratoContext, leadId: number): Promise<void> {
  const { data, error } = await admin.from('alquileres').select('numero_contrato')
    .eq('kommo_lead_id', leadId).neq('numero_contrato', ctx.numeroContrato)
    .not('estado', 'in', '(anulado,devuelto,perdido)');
  if (error) throw new Error('No se pudo verificar la asociación contractual del Lead.');
  if (data?.length) throw new Error('Este Lead ya pertenece a otra operación contractual vigente. Se requiere decisión del operador.');
}

async function persistIds(
  admin: SupabaseClient,
  ctx: ContratoContext,
  contactId: number,
  leadId: number,
): Promise<void> {
  if (ctx.clienteId) {
    await persistContactIdCas(admin, ctx.clienteId, contactId);
    const { error } = await admin
      .from('clientes')
      .update({ kommo_lead_id: leadId })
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
