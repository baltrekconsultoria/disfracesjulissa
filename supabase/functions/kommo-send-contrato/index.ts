import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.23.8';
import {
  addLeadNote,
  attachFileToLead,
  envNumber,
  getKommoConfig,
  updateLeadFields,
  uploadFile,
} from '../_shared/kommo.ts';
import { buildResumenContrato, loadContratoContext, resolveLeadForContrato } from '../_shared/contrato-lead.ts';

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

async function procesarEnvio(admin: any, envio: any): Promise<{ ok: boolean; message: string }> {
  const cfg = getKommoConfig();

  await admin
    .from('kommo_envios')
    .update({
      estado: 'procesando',
      intentos: (envio.intentos ?? 0) + 1,
      ultimo_intento_at: new Date().toISOString(),
    })
    .eq('id', envio.id);

  const ctx = await loadContratoContext(admin, envio.numero_contrato);
  const { contactId, leadId } = await resolveLeadForContrato(admin, cfg, ctx);

  // Descargar el PDF persistido
  if (!envio.pdf_path) throw new Error('El envío no tiene un PDF asociado.');
  const { data: file, error: dlErr } = await admin.storage.from('contratos').download(envio.pdf_path);
  if (dlErr || !file) throw new Error(`No se pudo leer el PDF: ${dlErr?.message ?? 'archivo no encontrado'}`);
  const bytes = new Uint8Array(await file.arrayBuffer());

  const tipo: 'ACEPTADO' | 'RECIBI' = envio.tipo;
  const fileName = `Contrato-${envio.numero_contrato}-${tipo}.pdf`;

  let fileUuid: string | null = null;
  let versionUuid: string | null = null;
  let adjuntoOk = false;
  try {
    const up = await uploadFile(cfg, bytes, fileName);
    fileUuid = up.uuid;
    versionUuid = up.versionUuid ?? null;
    await attachFileToLead(cfg, leadId, up.uuid);
    adjuntoOk = true;
  } catch (e) {
    console.error('kommo-send-contrato: fallo al adjuntar archivo', e instanceof Error ? e.message : e);
  }

  // Enlace temporal como respaldo (y para plantillas de WhatsApp con documento por URL)
  let signedUrl: string | null = null;
  try {
    const { data: signed } = await admin.storage
      .from('contratos')
      .createSignedUrl(envio.pdf_path, 60 * 60 * 24 * 7);
    signedUrl = signed?.signedUrl ?? null;
  } catch { /* opcional */ }

  const nota = [
    buildResumenContrato(ctx, tipo),
    adjuntoOk ? '\nEl PDF del contrato está adjunto a este lead.' : '',
    signedUrl ? `\nDescarga (válida 7 días): ${signedUrl}` : '',
  ].join('');
  await addLeadNote(cfg, leadId, nota);

  // Campos personalizados opcionales (se omiten si no hay IDs configurados)
  const fields: { field_id: number; value: string | number }[] = [];
  const fContrato = envNumber('KOMMO_FIELD_CONTRATO');
  const fLink = envNumber('KOMMO_FIELD_CONTRATO_LINK');
  const fEstado = envNumber('KOMMO_FIELD_CONTRATO_ESTADO');
  const fRecoge = envNumber('KOMMO_FIELD_FECHA_RECOGE');
  const fDevuelve = envNumber('KOMMO_FIELD_FECHA_DEVUELVE');
  if (fContrato) fields.push({ field_id: fContrato, value: envio.numero_contrato });
  if (fLink && signedUrl) fields.push({ field_id: fLink, value: signedUrl });
  if (fEstado) fields.push({ field_id: fEstado, value: tipo === 'ACEPTADO' ? 'CONTRATO ACEPTADO' : 'ENTREGADO' });
  if (fRecoge && ctx.fechaRecoge) fields.push({ field_id: fRecoge, value: Math.floor(new Date(ctx.fechaRecoge).getTime() / 1000) });
  if (fDevuelve && ctx.fechaDevuelve) fields.push({ field_id: fDevuelve, value: Math.floor(new Date(ctx.fechaDevuelve).getTime() / 1000) });
  if (fields.length) {
    try { await updateLeadFields(cfg, leadId, fields); }
    catch (e) { console.error('kommo-send-contrato: campos personalizados', e instanceof Error ? e.message : e); }
  }

  await admin
    .from('kommo_envios')
    .update({
      estado: 'enviado_kommo',
      kommo_contact_id: contactId,
      kommo_lead_id: leadId,
      kommo_file_uuid: fileUuid,
      kommo_version_uuid: versionUuid,
      enviado_kommo_at: new Date().toISOString(),
      ultimo_error: adjuntoOk ? null : 'PDF enviado como enlace: la carga del archivo a Kommo falló.',
      respuesta: { adjunto: adjuntoOk, lead_id: leadId, contact_id: contactId },
    })
    .eq('id', envio.id);

  return { ok: true, message: adjuntoOk ? 'Contrato adjuntado al lead.' : 'Contrato enviado como enlace al lead.' };
}

async function marcarError(admin: any, envioId: string, message: string) {
  await admin
    .from('kommo_envios')
    .update({ estado: 'error', ultimo_error: message.slice(0, 1000) })
    .eq('id', envioId);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: authHeader } } });
  const { data: userData } = await userClient.auth.getUser();
  if (!userData?.user) return json(401, { success: false, message: 'No autenticado.' });

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { success: false, message: 'Body inválido.' }); }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return json(400, { success: false, message: parsed.error.issues[0]?.message ?? 'Datos inválidos.' });
  }
  const { envio_id, retry_pending, max } = parsed.data;

  const admin = createClient(SUPABASE_URL, SERVICE);

  let envios: any[] = [];
  if (envio_id) {
    const { data, error } = await admin.from('kommo_envios').select('*').eq('id', envio_id).maybeSingle();
    if (error) return json(200, { success: false, message: error.message });
    if (!data) return json(404, { success: false, message: 'Envío no encontrado.' });
    if (data.estado === 'enviado_kommo') {
      return json(200, { success: true, message: 'El contrato ya fue enviado a Kommo.', skipped: true });
    }
    envios = [data];
  } else if (retry_pending) {
    const { data } = await admin
      .from('kommo_envios')
      .select('*')
      .in('estado', ['pendiente', 'error'])
      .lt('intentos', MAX_INTENTOS)
      .order('created_at', { ascending: true })
      .limit(max ?? 5);
    envios = data ?? [];
  } else {
    return json(400, { success: false, message: 'Indique envio_id o retry_pending.' });
  }

  const resultados: any[] = [];
  for (const envio of envios) {
    try {
      const r = await procesarEnvio(admin, envio);
      resultados.push({ envio_id: envio.id, ...r });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Error desconocido';
      console.error('kommo-send-contrato:', message);
      await marcarError(admin, envio.id, message);
      resultados.push({ envio_id: envio.id, ok: false, message });
    }
  }

  const ok = resultados.every((r) => r.ok);
  return json(200, { success: ok, procesados: resultados.length, resultados });
});
