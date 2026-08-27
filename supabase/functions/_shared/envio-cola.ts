// Procesamiento de la cola de envíos de contratos a Kommo.
// Compartido por kommo-send-contrato (disparo/reintento manual) y kommo-retry-queue (cron).
import {
  addLeadAttachmentNote,
  addLeadNote,
  attachFileToLead,
  clasificarError,
  envNumber,
  getDriveUrl,
  getKommoConfig,
  KommoError,
  leadHasFile,
  proximoIntento,
  resolveFileUuidByVersion,
  updateLeadFields,
  verifyLeadStage,
  uploadFileVersion,
  type KommoConfig,
  type UploadedFile,
} from './kommo.ts';
import { buildResumenContrato, loadContratoContext, resolveLeadForContrato } from './contrato-lead.ts';


export const MAX_INTENTOS = 5;
/** Un envío en "procesando" más de 15 minutos se considera colgado y vuelve a la cola. */
export const STUCK_MINUTES = 15;

/**
 * Claim atómico: solo un proceso puede pasar el envío de pendiente/error a procesando.
 * Devuelve la fila reclamada o null si otro proceso ya la tomó / ya está enviada.
 */
export async function claimEnvio(admin: any, envioId: string): Promise<any | null> {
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

/**
 * Persiste un checkpoint del archivo (version/file uuid) en la fila del envío.
 * Fail-closed: si el UPDATE falla, se aborta el envío con un error reintentable en
 * lugar de continuar hacia el attach sin haber guardado el checkpoint.
 */
async function guardarCheckpoint(admin: any, envioId: string, patch: Record<string, unknown>) {
  const { error } = await admin.from('kommo_envios').update(patch).eq('id', envioId);
  if (error) {
    throw new KommoError(
      `No se pudo persistir el checkpoint del archivo Kommo (${Object.keys(patch).join(', ')}): ${error.message}`,
      0,
      true,
    );
  }
}

/**
 * Obtiene el archivo listo para adjuntar, reanudando desde el último checkpoint:
 *  A) kommo_file_uuid presente  → se reutiliza (sin upload ni resolución).
 *  B) solo kommo_version_uuid   → sin upload, se resuelve el file_uuid con esa versión.
 *  C) sin checkpoints           → upload, se persiste el version_uuid ANTES de resolver.
 * En todos los casos el file_uuid resuelto se persiste ANTES de continuar al attach.
 */
export async function resolverArchivoEnvio(
  admin: any,
  cfg: KommoConfig,
  envio: any,
  fileName: string,
): Promise<UploadedFile> {
  // CASO A: ya tenemos el file_uuid definitivo.
  if (envio.kommo_file_uuid) {
    return { uuid: String(envio.kommo_file_uuid), versionUuid: envio.kommo_version_uuid ?? null };
  }

  let versionUuid: string | null = envio.kommo_version_uuid ? String(envio.kommo_version_uuid) : null;
  let driveUrl: string;
  let fileSize: number | undefined;

  // Los bytes del PDF se leen UNA sola vez: sirven para subir (caso C) y, en ambos
  // casos, para conocer el tamaño real que usa el resolver como filtro de búsqueda.
  const { data: pdf, error: dlErr } = await admin.storage.from('contratos').download(envio.pdf_path);
  if (dlErr || !pdf) throw new Error(`No se pudo leer el PDF: ${dlErr?.message ?? 'archivo no encontrado'}`);
  const bytes = new Uint8Array(await pdf.arrayBuffer());
  fileSize = bytes.byteLength;

  if (versionUuid) {
    // CASO B: la subida ya ocurrió en un intento anterior; no se vuelve a subir el PDF.
    console.log('[kommo] envio reanudado desde checkpoint de version_uuid (sin reupload)');
    driveUrl = await getDriveUrl(cfg);
  } else {
    // CASO C: subida nueva.
    const subida = await uploadFileVersion(cfg, bytes, fileName);
    driveUrl = subida.driveUrl;
    versionUuid = subida.versionUuid;
    // Checkpoint inmediato: antes de resolver el file_uuid.
    await guardarCheckpoint(admin, envio.id, { kommo_version_uuid: versionUuid });
  }

  const fileUuid = await resolveFileUuidByVersion(driveUrl, cfg, fileName, versionUuid, undefined, fileSize);

  // Checkpoint inmediato: antes del attach.
  await guardarCheckpoint(admin, envio.id, { kommo_file_uuid: fileUuid });
  return { uuid: fileUuid, versionUuid };
}

export async function procesarEnvio(

  admin: any,
  envio: any,
): Promise<{ ok: boolean; message: string; warnings: string[] }> {
  const cfg = getKommoConfig();
  const warnings: string[] = [];

  const ctx = await loadContratoContext(admin, envio.numero_contrato);
  const { contactId, leadId } = await resolveLeadForContrato(admin, cfg, ctx);

  if (!envio.pdf_path) throw new Error('El envío no tiene un PDF asociado.');

  const tipo: 'ACEPTADO' | 'RECIBI' = envio.tipo;
  const fileName = `Contrato-${envio.numero_contrato}-${tipo}.pdf`;

  const file = await resolverArchivoEnvio(admin, cfg, envio, fileName);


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

  let etapaVerificada: { pipelineId: number | null; statusId: number | null } | null = null;

  if (fields.length || stageId) {
    if (stageId) {
      // La etapa es parte del objetivo funcional: si no se puede mover o no queda en la
      // etapa esperada, el envío NO puede declararse exitoso.
      await updateLeadFields(cfg, leadId, fields, { statusId: stageId, pipelineId });
      const check = await verifyLeadStage(cfg, leadId, { statusId: stageId, pipelineId });
      etapaVerificada = check.actual;
      if (!check.ok) {
        throw new Error(`El lead no quedó en la etapa esperada (${check.detalle}).`);
      }
    } else {
      try {
        await updateLeadFields(cfg, leadId, fields, { statusId: null, pipelineId });
      } catch (e) {
        warnings.push(`Campos del lead no actualizados: ${e instanceof Error ? e.message : e}`);
      }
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
      respuesta: {
        adjunto: true,
        lead_id: leadId,
        contact_id: contactId,
        file_uuid: file.uuid,
        pipeline_id: etapaVerificada?.pipelineId ?? null,
        status_id: etapaVerificada?.statusId ?? null,
        etapa_verificada: Boolean(etapaVerificada),
        warnings,
      },

    })
    .eq('id', envio.id);

  return { ok: true, message: 'Contrato adjuntado al lead de Kommo.', warnings };
}

/** Guarda el fallo clasificado y programa (o no) el próximo intento. */
export async function marcarError(admin: any, envioId: string, intentos: number, e: unknown): Promise<string> {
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

/** Procesa una lista de envíos respetando el claim atómico. */
export async function procesarLote(admin: any, ids: string[]): Promise<any[]> {
  const resultados: any[] = [];
  for (const id of ids) {
    const envio = await claimEnvio(admin, id);
    if (!envio) {
      resultados.push({ envio_id: id, ok: true, skipped: true, message: 'Envío ya procesado, en curso o sin intentos disponibles.' });
      continue;
    }
    try {
      const r = await procesarEnvio(admin, envio);
      resultados.push({ envio_id: id, ...r });
    } catch (e) {
      console.error('kommo envío', id, e instanceof Error ? e.message : e);
      const message = await marcarError(admin, id, envio.intentos ?? 1, e);
      resultados.push({ envio_id: id, ok: false, message });
    }
  }
  return resultados;
}

/** Devuelve a la cola los envíos que quedaron colgados en "procesando". */
export async function rescatarColgados(admin: any): Promise<number> {
  const limite = new Date(Date.now() - STUCK_MINUTES * 60_000).toISOString();
  const { data } = await admin
    .from('kommo_envios')
    .update({ estado: 'error', mensaje_usuario: 'El envío se interrumpió; se reintentará automáticamente.', reintentable: true, proximo_intento_at: null })
    .eq('estado', 'procesando')
    .lt('ultimo_intento_at', limite)
    .select('id');
  return (data ?? []).length;
}

/** Ids de envíos listos para reintentar (respetando la espera creciente). */
export async function envíosPendientes(admin: any, max: number): Promise<string[]> {
  const ahora = new Date().toISOString();
  const { data } = await admin
    .from('kommo_envios')
    .select('id')
    .in('estado', ['pendiente', 'error'])
    .eq('reintentable', true)
    .lt('intentos', MAX_INTENTOS)
    .or(`proximo_intento_at.is.null,proximo_intento_at.lte.${ahora}`)
    .order('created_at', { ascending: true })
    .limit(max);
  return (data ?? []).map((r: any) => r.id);
}
