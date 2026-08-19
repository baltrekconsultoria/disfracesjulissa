import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.23.8';
import {
  addLeadAttachmentNote,
  addLeadNote,
  attachFileToLead,
  clasificarError,
  envNumber,
  getKommoConfig,
  leadHasFile,
  proximoIntento,
  updateLeadFields,
  uploadFile,
  type UploadedFile,
} from '../_shared/kommo.ts';
import { buildResumenContrato, loadContratoContext, resolveLeadForContrato } from '../_shared/contrato-lead.ts';
import { authorize } from '../_shared/authorize.ts';

const BodySchema = z.object({
  envio_id: z.string().uuid().optional(),
  /** Modo reintento: procesa hasta N envíos pendientes/erróneos. */
  retry_pending: z.boolean().optional(),
  max: z.number().int().min(1).max(20).optional(),
});

const MAX_INTENTOS = 5;

function json(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Claim atómico: solo un proceso puede pasar el envío de pendiente/error a procesando.
 * Devuelve la fila reclamada o null si otro proceso ya la tomó / ya está enviada.
 */
async function claimEnvio(admin: any, envioId: string): Promise<any | null> {
  const { data } = await admin
    .from('kommo_envios')
    .select('id, intentos')
    .eq('id', envioId)
    .maybeSingle();
  if (!data) return null;

  const { data: claimed } = await admin
    .from('kommo_envios')
    .update({
      estado: 'procesando',
      intentos: (data.intentos ?? 0) + 1,
      ultimo_intento_at: new Date().toISOString(),
    })
    .eq('id', envioId)
    .in('estado', ['pendiente', 'error'])
    .lt('intentos', MAX_INTENTOS)
    .select('*')
    .maybeSingle();

  return claimed ?? null;
}

async function procesarEnvio(admin: any, envio: any): Promise<{ ok: boolean; message: string; warnings: string[] }> {
  const cfg = getKommoConfig();
  const warnings: string[] = [];

  const ctx = await loadContratoContext(admin, envio.numero_contrato);
  const { contactId, leadId } = await resolveLeadForContrato(admin, cfg, ctx);

  if (!envio.pdf_path) throw new Error('El envío no tiene un PDF asociado.');

  const tipo: 'ACEPTADO' | 'RECIBI' = envio.tipo;
  const fileName = `Contrato-${envio.numero_contrato}-${tipo}.pdf`;

  // Reutiliza una subida previa válida en lugar de volver a subir el mismo PDF.
  let file: UploadedFile;
  if (envio.kommo_file_uuid) {
    file = { uuid: String(envio.kommo_file_uuid), versionUuid: envio.kommo_version_uuid ?? null };
  } else {
    const { data: pdf, error: dlErr } = await admin.storage.from('contratos').download(envio.pdf_path);
    if (dlErr || !pdf) throw new Error(`No se pudo leer el PDF: ${dlErr?.message ?? 'archivo no encontrado'}`);
    const bytes = new Uint8Array(await pdf.arrayBuffer());
    file = await uploadFile(cfg, bytes, fileName);
    await admin
      .from('kommo_envios')
      .update({ kommo_file_uuid: file.uuid, kommo_version_uuid: file.versionUuid })
      .eq('id', envio.id);
  }

  // El adjunto es obligatorio: si falla, el envío queda en error.
  await attachFileToLead(cfg, leadId, file.uuid);
  const adjuntado = await leadHasFile(cfg, leadId, file.uuid);
  if (!adjuntado) {
    throw new Error('Kommo aceptó la petición pero el PDF no aparece adjunto al lead. Revise el scope "Access to files".');
  }

  try {
    await addLeadAttachmentNote(cfg, leadId, file, fileName);
  } catch (e) {
    warnings.push(`Nota de adjunto no creada: ${e instanceof Error ? e.message : e}`);
  }

  try {
    await addLeadNote(cfg, leadId, buildResumenContrato(ctx, tipo));
  } catch (e) {
    warnings.push(`Nota de resumen no creada: ${e instanceof Error ? e.message : e}`);
  }

  // Campos personalizados opcionales (se omiten si no hay IDs configurados)
  const fields: { field_id: number; value: string | number }[] = [];
  const fContrato = envNumber('KOMMO_FIELD_CONTRATO');
  const fEstado = envNumber('KOMMO_FIELD_CONTRATO_ESTADO');
  const fRecoge = envNumber('KOMMO_FIELD_FECHA_RECOGE');
  const fDevuelve = envNumber('KOMMO_FIELD_FECHA_DEVUELVE');
  if (fContrato) fields.push({ field_id: fContrato, value: envio.numero_contrato });
  if (fEstado) fields.push({ field_id: fEstado, value: tipo === 'ACEPTADO' ? 'CONTRATO ACEPTADO' : 'ENTREGADO' });
  if (fRecoge && ctx.fechaRecoge) fields.push({ field_id: fRecoge, value: Math.floor(new Date(ctx.fechaRecoge).getTime() / 1000) });
  if (fDevuelve && ctx.fechaDevuelve) fields.push({ field_id: fDevuelve, value: Math.floor(new Date(ctx.fechaDevuelve).getTime() / 1000) });

  // Etapa por evento (opcional y explícita: nunca se inventan IDs).
  const stageId = tipo === 'ACEPTADO'
    ? envNumber('KOMMO_STAGE_ACEPTADO_ID')
    : envNumber('KOMMO_STAGE_ENTREGADO_ID');
  const pipelineId = envNumber('KOMMO_PIPELINE_ID');
  if (!stageId) {
    warnings.push(
      `Etapa omitida: configure ${tipo === 'ACEPTADO' ? 'KOMMO_STAGE_ACEPTADO_ID' : 'KOMMO_STAGE_ENTREGADO_ID'} para mover el lead automáticamente.`,
    );
  }

  if (fields.length || stageId) {
    try {
      await updateLeadFields(cfg, leadId, fields, { statusId: stageId, pipelineId });
    } catch (e) {
      warnings.push(`Campos/etapa del lead no actualizados: ${e instanceof Error ? e.message : e}`);
    }
  }

  await admin
    .from('kommo_envios')
    .update({
      estado: 'enviado_kommo',
      kommo_contact_id: contactId,
      kommo_lead_id: leadId,
      kommo_file_uuid: file.uuid,
      kommo_version_uuid: file.versionUuid,
      enviado_kommo_at: new Date().toISOString(),
      ultimo_error: warnings.length ? warnings.join(' | ').slice(0, 1000) : null,
      mensaje_usuario: null,
      reintentable: true,
      proximo_intento_at: null,
      respuesta: { adjunto: true, lead_id: leadId, contact_id: contactId, file_uuid: file.uuid, warnings },
    })
    .eq('id', envio.id);

  return { ok: true, message: 'Contrato adjuntado al lead de Kommo.', warnings };
}

async function marcarError(admin: any, envioId: string, intentos: number, e: unknown) {
  const { reintentable, mensajeUsuario, tecnico } = clasificarError(e);
  await admin
    .from('kommo_envios')
    .update({
      estado: 'error',
      ultimo_error: tecnico,
      mensaje_usuario: mensajeUsuario,
      reintentable,
      proximo_intento_at: reintentable ? proximoIntento(intentos) : null,
    })
    .eq('id', envioId);
  return mensajeUsuario;
}


Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });

  const auth = await authorize(req, 'alquileres', 'write');
  if (!auth.ok || !auth.admin) return json(auth.status, { success: false, message: auth.message });
  const admin = auth.admin;

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { success: false, message: 'Body inválido.' }); }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return json(400, { success: false, message: parsed.error.issues[0]?.message ?? 'Datos inválidos.' });
  }
  const { envio_id, retry_pending, max } = parsed.data;

  const candidatos: string[] = [];
  if (envio_id) {
    const { data, error } = await admin.from('kommo_envios').select('id, estado').eq('id', envio_id).maybeSingle();
    if (error) return json(200, { success: false, message: error.message });
    if (!data) return json(404, { success: false, message: 'Envío no encontrado.' });
    if (data.estado === 'enviado_kommo') {
      return json(200, { success: true, skipped: true, message: 'El contrato ya fue enviado a Kommo.' });
    }
    if (data.estado === 'procesando') {
      return json(200, { success: true, skipped: true, message: 'El envío ya se está procesando.' });
    }
    // Reintento manual del operador: siempre se le da otra oportunidad al envío.
    await admin
      .from('kommo_envios')
      .update({ intentos: 0, reintentable: true, proximo_intento_at: null })
      .eq('id', data.id);
    candidatos.push(data.id);
  } else if (retry_pending) {
    const ahora = new Date().toISOString();
    const { data } = await admin
      .from('kommo_envios')
      .select('id')
      .in('estado', ['pendiente', 'error'])
      .eq('reintentable', true)
      .lt('intentos', MAX_INTENTOS)
      .or(`proximo_intento_at.is.null,proximo_intento_at.lte.${ahora}`)
      .order('created_at', { ascending: true })
      .limit(max ?? 5);
    candidatos.push(...(data ?? []).map((r: any) => r.id));
  } else {
    return json(400, { success: false, message: 'Indique envio_id o retry_pending.' });
  }

  const resultados: any[] = [];
  for (const id of candidatos) {
    const envio = await claimEnvio(admin, id);
    if (!envio) {
      resultados.push({ envio_id: id, ok: true, skipped: true, message: 'Envío ya procesado, en curso o sin intentos disponibles.' });
      continue;
    }
    try {
      const r = await procesarEnvio(admin, envio);
      resultados.push({ envio_id: id, ...r });
    } catch (e) {
      console.error('kommo-send-contrato:', e instanceof Error ? e.message : e);
      const message = await marcarError(admin, id, envio.intentos ?? 1, e);
      resultados.push({ envio_id: id, ok: false, message });
    }
  }


  const ok = resultados.every((r) => r.ok);
  return json(200, { success: ok, procesados: resultados.length, resultados });
});
