// Procesamiento de la cola de envíos de contratos a Kommo.
// Compartido por kommo-send-contrato (disparo/reintento manual) y kommo-retry-queue (cron).
import { estadosPorContrato, evaluarElegibilidad, verificarElegibilidadEnvio } from './elegibilidad-envio.ts';
import {
  addLeadAttachmentNote,
  addLeadNote,
  attachFileToLead,
  clasificarError,
  classifyLegacyCheckpoint,
  envNumber,
  getDriveUrl,
  getKommoConfig,
  KommoError,
  leadHasFile,
  proximoIntento,
  resolveFileUuidByVersion,
  resolveVersionUuidByFile,
  updateLeadFields,
  getLeadStage,
  verifyLeadStageWithBackoff,
  uploadFileVersion,
  type KommoConfig,
  type LeadStage,
  type UploadedFile,
} from './kommo.ts';
import { fechaNegocioAKommoEpoch } from './fechas-kommo.ts';

import { buildResumenContrato, loadContratoContext, resolveLeadForContrato } from './contrato-lead.ts';
import {
  assertSinFlagsSalesbot,
  camposEvento,
  casoEnvio,
  contratoPublicoUrl,
  detectarConflicto,
  leerEventosLead,
  verificarCampos,
  type CampoKommo,
  type CasoEnvio,
} from './contrato-whatsapp.ts';
import { getLeadWithContacts } from './kommo.ts';
import { bloqueaReintento, codigoError, crmError, type ErrorCode } from './error-codes.ts';


export const MAX_INTENTOS = 5;
/** Un envío en "procesando" más de 15 minutos se considera colgado y vuelve a la cola. */
export const STUCK_MINUTES = 15;

export type ModoEnvio = 'automatico' | 'manual_controlado';

/** Pasos formales del envío. file/version se derivan de kommo_file_uuid/kommo_version_uuid. */
export const PASOS_ENVIO = ['file_linked', 'note_attachment', 'note_summary', 'event_prepared', 'stage_updated'] as const;
export type PasoEnvio = typeof PASOS_ENVIO[number];

/** Estado de checkpoints legible: pdf_local → file_created → version_created → ... → complete. */
export function estadoCheckpoints(envio: any): string[] {
  const done: string[] = [];
  if (envio?.pdf_path) done.push('pdf_local');
  if (envio?.kommo_file_uuid) done.push('file_created');
  if (envio?.kommo_version_uuid) done.push('version_created');
  const cp = envio?.respuesta?.checkpoints ?? {};
  for (const paso of PASOS_ENVIO) if (cp[paso]) done.push(paso);
  if (envio?.estado === 'enviado_kommo') done.push('complete');
  return done;
}

/** Primer paso pendiente (la recuperación continúa desde aquí). */
export function primerPasoPendiente(envio: any): PasoEnvio | 'complete' {
  const cp = envio?.respuesta?.checkpoints ?? {};
  return PASOS_ENVIO.find((p) => !cp[p]) ?? 'complete';
}

function respuestaDe(envio: any): Record<string, any> {
  const r = envio?.respuesta;
  return r && typeof r === 'object' && !Array.isArray(r) ? r : {};
}

/**
 * Claim atómico con fencing: solo un proceso puede pasar el envío de pendiente/error a
 * procesando. Genera un token y una generación de worker persistidos en respuesta.worker.
 * Modo manual_controlado: no exige intentos < MAX, NO incrementa ni resetea intentos,
 * mantiene reintentable=false y registra la auditoría del intento manual.
 */
export async function claimEnvio(admin: any, envioId: string, opts: { modo?: ModoEnvio; userId?: string | null } = {}): Promise<any | null> {
  const modo: ModoEnvio = opts.modo ?? 'automatico';
  const { data } = await admin
    .from('kommo_envios')
    .select('id, intentos, estado, respuesta, ultimo_intento_at, reintentable, proximo_intento_at')
    .eq('id', envioId)
    .maybeSingle();
  if (!data) return null;

  const prev = respuestaDe(data);
  const token = crypto.randomUUID();
  const generation = Number(prev.worker?.generation ?? 0) + 1;
  const ahora = new Date().toISOString();
  const respuesta: Record<string, any> = { ...prev, worker: { token, generation, modo, at: ahora } };
  const patch: Record<string, unknown> = { estado: 'procesando', ultimo_intento_at: ahora, respuesta };
  if (modo === 'manual_controlado') {
    const log = Array.isArray(prev.manual_log) ? prev.manual_log : [];
    respuesta.manual_intentos = Number(prev.manual_intentos ?? 0) + 1;
    respuesta.manual_log = [...log, { at: ahora, user_id: opts.userId ?? null, generation }].slice(-20);
    patch.reintentable = false;
    patch.proximo_intento_at = null;
  } else {
    patch.intentos = (data.intentos ?? 0) + 1;
  }

  let q = admin.from('kommo_envios').update(patch).eq('id', envioId).in('estado', ['pendiente', 'error']);
  if (modo === 'automatico') q = q.lt('intentos', MAX_INTENTOS);
  // CAS sobre la marca observada: dos reclamos simultáneos no pueden ganar ambos.
  q = data.ultimo_intento_at == null ? q.is('ultimo_intento_at', null) : q.eq('ultimo_intento_at', data.ultimo_intento_at);
  const { data: claimed } = await q.select('*').maybeSingle();
  if (!claimed) return null;
  return { ...claimed, respuesta: respuestaDe(claimed).worker ? claimed.respuesta : respuesta, _worker: { token, generation, modo }, _prev: data };
}

/** Devuelve la fila a su estado previo al claim (solo si este worker sigue siendo dueño). */
export async function restaurarClaim(admin: any, envio: any): Promise<void> {
  const p = envio?._prev;
  if (!p) return;
  await admin.from('kommo_envios').update({
    estado: p.estado, intentos: p.intentos, reintentable: p.reintentable, proximo_intento_at: p.proximo_intento_at,
    ultimo_intento_at: p.ultimo_intento_at, respuesta: p.respuesta ?? {},
  }).eq('id', envio.id).eq('estado', 'procesando').eq('respuesta->worker->>token', envio._worker?.token);
}

/** Fencing: el worker sigue siendo dueño del envío. Si no, STALE_WORKER (nunca escribe). */
export async function assertWorkerVigente(admin: any, envio: any): Promise<void> {
  const token = envio?._worker?.token;
  if (!token) return; // llamadas directas sin claim (tests/legacy)
  const { data, error } = await admin.from('kommo_envios').select('estado, respuesta').eq('id', envio.id).maybeSingle();
  if (error) throw crmError('API_TEMPORARY', 'No se pudo confirmar la propiedad del envío.', true);
  if (data?.estado !== 'procesando' || respuestaDe(data).worker?.token !== token) {
    throw crmError('STALE_WORKER', 'Otro proceso tomó este envío. Este worker se detiene sin modificar nada.', false);
  }
}

/** Persiste un paso completado (fenced por token de worker). */
async function marcarPaso(admin: any, envio: any, paso: PasoEnvio): Promise<void> {
  const respuesta = respuestaDe(envio);
  respuesta.checkpoints = { ...(respuesta.checkpoints ?? {}), [paso]: new Date().toISOString() };
  envio.respuesta = respuesta;
  let q = admin.from('kommo_envios').update({ respuesta });
  const token = envio?._worker?.token;
  if (token) q = q.eq('estado', 'procesando').eq('respuesta->worker->>token', token);
  const { error } = await q.eq('id', envio.id);
  if (error) throw new KommoError(`No se pudo persistir el checkpoint ${paso}: ${error.message}`, 0, true);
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
 *  A) kommo_file_uuid presente  → se reutiliza (sin upload ni consultas).
 *  B) solo kommo_version_uuid   → puede ser un checkpoint LEGACY mal etiquetado (contiene
 *     en realidad un file_uuid): se comprueba con GET /files/{valor}. Si es archivo se
 *     corrigen ambos checkpoints sin reupload; si responde 404 se usa la resolución
 *     legacy por listado (versión real).
 *  C) sin checkpoints           → upload (devuelve el file_uuid), GET /files/{file_uuid}
 *     para el version_uuid real y persistencia de AMBOS antes del attach.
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

  const legacyValor: string | null = envio.kommo_version_uuid ? String(envio.kommo_version_uuid) : null;

  // Los bytes del PDF se leen UNA sola vez: sirven para subir (caso C) y para validar
  // el tamaño real del archivo en el Drive.
  const { data: pdf, error: dlErr } = await admin.storage.from('contratos').download(envio.pdf_path);
  if (dlErr || !pdf) throw new Error(`No se pudo leer el PDF: ${dlErr?.message ?? 'archivo no encontrado'}`);
  const bytes = new Uint8Array(await pdf.arrayBuffer());
  const fileSize = bytes.byteLength;

  if (legacyValor) {
    // CASO B: la subida ya ocurrió en un intento anterior; no se vuelve a subir el PDF.
    console.log('[kommo] envio reanudado desde checkpoint previo (sin reupload)');
    const driveUrl = await getDriveUrl(cfg);
    const legacy = await classifyLegacyCheckpoint(driveUrl, cfg, legacyValor);
    if (legacy) {
      console.log('[kommo] checkpoint legacy detectado: el version_uuid guardado era en realidad el file_uuid');
      await guardarCheckpoint(admin, envio.id, {
        kommo_file_uuid: legacy.fileUuid,
        kommo_version_uuid: legacy.versionUuid,
      });
      return { uuid: legacy.fileUuid, versionUuid: legacy.versionUuid };
    }
    // Checkpoint de versión real (legacy): resolución por listado.
    const fileUuidLegacy = await resolveFileUuidByVersion(driveUrl, cfg, fileName, legacyValor, undefined, fileSize);
    await guardarCheckpoint(admin, envio.id, { kommo_file_uuid: fileUuidLegacy });
    return { uuid: fileUuidLegacy, versionUuid: legacyValor };
  }

  // CASO C: subida nueva. El upload devuelve el FILE_UUID.
  const { driveUrl, fileUuid } = await uploadFileVersion(cfg, bytes, fileName);
  const versionUuid = await resolveVersionUuidByFile(driveUrl, cfg, fileUuid, fileSize);
  // Checkpoint inmediato de AMBOS valores: antes del attach.
  await guardarCheckpoint(admin, envio.id, { kommo_file_uuid: fileUuid, kommo_version_uuid: versionUuid });
  return { uuid: fileUuid, versionUuid };
}


/**
 * Mueve el lead a la etapa objetivo de forma endurecida (fail-closed):
 *  0) stageId ausente → no se toca la etapa; solo campos personalizados (best-effort).
 *  1) stageId presente exige KOMMO_PIPELINE_ID: nunca se hace PATCH con status_id sin pipeline_id.
 *  2) GET previo del lead: se valida id y que pertenezca al embudo esperado (no se arrastran
 *     leads de otro embudo).
 *  3) Idempotencia: si ya está en (pipeline, etapa) objetivo no se hace PATCH.
 *  4) PATCH con status_id + pipeline_id y verificación con backoff acotado (3 lecturas).
 */
export async function aplicarEtapaLead(
  cfg: KommoConfig,
  leadId: number,
  fields: CampoKommo[],
  stageId: number | null,
  pipelineId: number | null,
  warnings: string[],
  opts?: { sleep?: (ms: number) => Promise<void> },
): Promise<LeadStage | null> {
  // Sin etapa configurada: comportamiento actual (omisión con warning ya registrado).
  if (!stageId) {
    if (fields.length) {
      try {
        await updateLeadFields(cfg, leadId, fields, { statusId: null, pipelineId });
      } catch (e) {
        warnings.push(`Campos del lead no actualizados: ${e instanceof Error ? e.message : e}`);
      }
    }
    return null;
  }

  // 1) Configuración incompleta: etapa sin embudo es un movimiento ciego.
  if (!pipelineId) {
    throw new KommoError(
      'Configuración incompleta: hay una etapa configurada pero falta KOMMO_PIPELINE_ID. No se mueve el lead.',
      0,
      false,
    );
  }

  // 2) Lectura previa obligatoria (un error HTTP aquí aborta: no se mueve a ciegas).
  const previo = await getLeadStage(cfg, leadId);
  if (previo.id !== leadId) {
    throw new KommoError(
      `Kommo devolvió un lead distinto al solicitado (esperado ${leadId}, recibido ${previo.id ?? '—'}).`,
      0,
      false,
    );
  }
  if (previo.pipelineId !== pipelineId) {
    throw new KommoError(
      `El lead ${leadId} pertenece al embudo ${previo.pipelineId ?? '—'} y el esperado es ${pipelineId}. No se mueve la etapa.`,
      0,
      false,
    );
  }

  // 3) Idempotencia: ya está donde debe estar.
  if (previo.statusId === stageId) {
    console.log(`[kommo] etapa ya correcta para el lead ${leadId} (${pipelineId}/${stageId}): no se hace PATCH`);
    if (fields.length) {
      try {
        await updateLeadFields(cfg, leadId, fields, { statusId: null, pipelineId: null });
      } catch (e) {
        warnings.push(`Campos del lead no actualizados: ${e instanceof Error ? e.message : e}`);
      }
    }
    return previo;
  }

  // 4) PATCH + verificación con backoff.
  await updateLeadFields(cfg, leadId, fields, { statusId: stageId, pipelineId });
  const check = await verifyLeadStageWithBackoff(cfg, leadId, { statusId: stageId, pipelineId }, opts);
  if (!check.ok) {
    throw new Error(`El lead no quedó en la etapa esperada (${check.detalle}).`);
  }
  return check.actual;
}

/**
 * ¿El contrato fue creado como SALIDA INMEDIATA ("el cliente se lo lleva ahora")?
 *
 * Indicador PERSISTENTE: se sella en `kommo_envios.respuesta.salida_inmediata` de la fila
 * ACEPTADO en el momento de crear el contrato. Sobrevive a refresh, retry y a la ejecución
 * posterior de la edge function. Nunca se infiere por timestamps.
 */
export async function esSalidaInmediata(admin: any, envio: any): Promise<boolean> {
  if (envio?.respuesta?.salida_inmediata === true) return true;
  if (envio?.tipo === 'ACEPTADO') return false;
  const { data } = await admin
    .from('kommo_envios')
    .select('respuesta')
    .eq('numero_contrato', envio.numero_contrato)
    .eq('tipo', 'ACEPTADO')
    .maybeSingle();
  return (data as any)?.respuesta?.salida_inmediata === true;
}

/**
 * Prepara el lead para el Salesbot de WhatsApp: URL pública + casilla de evento,
 * SIEMPRE antes de mover la etapa. Fail-closed: cualquier fallo lanza y la etapa no se toca.
 */
export async function prepararEventoWhatsapp(
  cfg: KommoConfig,
  leadId: number,
  caso: CasoEnvio,
  url: string,
): Promise<void> {
  const leadPrevio = await getLeadWithContacts(cfg, leadId);
  const conflicto = detectarConflicto(caso, leerEventosLead(leadPrevio));
  if (conflicto) {
    throw new KommoError(
      `Conflicto de casillas en el lead ${leadId} para ${caso}: ${conflicto}. No se movió la etapa ni se modificó el lead.`,
      0,
      false,
    );
  }

  const campos = camposEvento(caso, url);
  assertSinFlagsSalesbot(campos);
  await updateLeadFields(cfg, leadId, campos, { statusId: null, pipelineId: null });

  const leadPost = await getLeadWithContacts(cfg, leadId);
  const check = verificarCampos(caso, leadPost, url);
  if (!check.ok) throw new Error(`No se pudo preparar el envío por WhatsApp (${check.detalle}).`);
}




export async function procesarEnvio(

  admin: any,
  envio: any,
): Promise<{ ok: boolean; message: string; warnings: string[] }> {
  const cfg = getKommoConfig();
  const warnings: string[] = [];

  const ctx = await loadContratoContext(admin, envio.numero_contrato);
  // Fencing antes de la resolución/creación CRM.
  await assertWorkerVigente(admin, envio);
  const { contactId, leadId, created } = await resolveLeadForContrato(admin, cfg, ctx);
  envio.respuesta = { ...respuestaDe(envio), crm_creacion: created ? 'confirmada' : 'no_requerida' };
  const cp = () => (respuestaDe(envio).checkpoints ?? {}) as Record<string, string>;

  if (!envio.pdf_path) throw new Error('El envío no tiene un PDF asociado.');

  const tipo: 'ACEPTADO' | 'RECIBI' = envio.tipo;
  const fileName = `Contrato-${envio.numero_contrato}-${tipo}.pdf`;

  const file = await resolverArchivoEnvio(admin, cfg, envio, fileName);


  // El adjunto es obligatorio e idempotente: si ya está adjunto (o Kommo responde 409
  // porque ya existe), se confirma con el GET oficial y no se reintenta indefinidamente.
  if (!cp().file_linked) {
    await adjuntarIdempotente(
      (u) => attachFileToLead(cfg, leadId, u),
      (u) => leadHasFile(cfg, leadId, u),
      file.uuid,
    );
    await marcarPaso(admin, envio, 'file_linked');
  }

  // Las notas se crean una sola vez: el checkpoint impide duplicarlas al reanudar.
  if (!cp().note_attachment) {
    try {
      await addLeadAttachmentNote(cfg, leadId, file, fileName);
      await marcarPaso(admin, envio, 'note_attachment');
    } catch (e) {
      warnings.push(`Nota de adjunto no creada: ${e instanceof Error ? e.message : e}`);
    }
  }

  if (!cp().note_summary) {
    try {
      await addLeadNote(cfg, leadId, buildResumenContrato(ctx, tipo));
      await marcarPaso(admin, envio, 'note_summary');
    } catch (e) {
      warnings.push(`Nota de resumen no creada: ${e instanceof Error ? e.message : e}`);
    }
  }

  // Campos personalizados opcionales (se omiten si no hay IDs configurados)
  const fields: CampoKommo[] = [];
  const fEstado = envNumber('KOMMO_FIELD_CONTRATO_ESTADO');
  const fRecoge = envNumber('KOMMO_FIELD_FECHA_RECOGE');
  const fDevuelve = envNumber('KOMMO_FIELD_FECHA_DEVUELVE');
  // Creation-only correlation: never PATCH/backfill a historical Lead's reference.
  if (fEstado) fields.push({ field_id: fEstado, value: tipo === 'ACEPTADO' ? 'CONTRATO ACEPTADO' : 'ENTREGADO' });
  const epochRecoge = fechaNegocioAKommoEpoch(ctx.fechaRecoge);
  const epochDevuelve = fechaNegocioAKommoEpoch(ctx.fechaDevuelve);
  if (fRecoge && epochRecoge != null) fields.push({ field_id: fRecoge, value: epochRecoge });
  if (fDevuelve && epochDevuelve != null) fields.push({ field_id: fDevuelve, value: epochDevuelve });

  // Caso de negocio (indicador persistente, nunca inferido por timestamps).
  const salidaInmediata = await esSalidaInmediata(admin, envio);
  const caso = casoEnvio(tipo, salidaInmediata);

  // Etapa por evento (opcional y explícita: nunca se inventan IDs).
  let stageId = tipo === 'ACEPTADO'
    ? envNumber('KOMMO_STAGE_ACEPTADO_ID')
    : envNumber('KOMMO_STAGE_ENTREGADO_ID');
  const pipelineId = envNumber('KOMMO_PIPELINE_ID');

  let urlPublica: string | null = null;
  if (caso === 'RESERVA_OMITIDA') {
    // OMISIÓN INTENCIONAL (salida inmediata): el PDF se sube y adjunta, pero no se marca
    // el evento de RESERVA ni se mueve la etapa, para no disparar el Salesbot de reserva.
    // El WhatsApp saldrá una sola vez con el momento RECIBÍ (SALIDA_INMEDIATA).
    stageId = null;
    warnings.push('Salida inmediata: envío de WhatsApp de reserva omitido intencionalmente; se notificará con la entrega.');
  } else {
    if (!stageId) {
      warnings.push(
        `Etapa omitida: configure ${tipo === 'ACEPTADO' ? 'KOMMO_STAGE_ACEPTADO_ID' : 'KOMMO_STAGE_ENTREGADO_ID'} para mover el lead automáticamente.`,
      );
    }
    // Secuencia obligatoria: PDF → URL → casilla → verificación → ETAPA.
    urlPublica = contratoPublicoUrl(envio.id);
    if (!cp().event_prepared) {
      await assertWorkerVigente(admin, envio); // antes de URL/evento
      await prepararEventoWhatsapp(cfg, leadId, caso, urlPublica);
      await marcarPaso(admin, envio, 'event_prepared');
    }
  }

  await assertWorkerVigente(admin, envio); // antes del movimiento de etapa
  const etapaVerificada = await aplicarEtapaLead(cfg, leadId, fields, stageId, pipelineId, warnings);
  await marcarPaso(admin, envio, 'stage_updated');
  await assertWorkerVigente(admin, envio); // antes del cierre enviado_kommo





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
      reintentable: envio?._worker?.modo !== 'manual_controlado',
      proximo_intento_at: null,
      respuesta: {
        // El indicador de salida inmediata es persistente: nunca se pierde al cerrar el envío.
        ...(envio.respuesta ?? {}),
        salida_inmediata: salidaInmediata,
        caso,
        contrato_url: urlPublica,
        adjunto: true,
        lead_id: leadId,
        contact_id: contactId,
        file_uuid: file.uuid,
        pipeline_id: etapaVerificada?.pipelineId ?? null,
        status_id: etapaVerificada?.statusId ?? null,
        etapa_verificada: Boolean(etapaVerificada),
        warnings,
        error_code: null,
        checkpoints: { ...(respuestaDe(envio).checkpoints ?? {}), complete: new Date().toISOString() },
      },

    })
    .eq('estado', 'procesando')
    .eq('id', envio.id);

  return { ok: true, message: 'Contrato adjuntado al lead de Kommo.', warnings };
}

/**
 * Guarda el fallo clasificado con código estructurado.
 * frozen (modo manual_controlado) → reintentable=false siempre, sin próxima fecha.
 * Con worker: solo escribe si sigue siendo el dueño (fencing).
 */
export async function marcarError(
  admin: any, envioId: string, intentos: number, e: unknown,
  opts: { frozen?: boolean; envio?: any } = {},
): Promise<string> {
  const clasif = clasificarError(e);
  const code: ErrorCode = codigoError(e);
  // Decisión por código estructurado; errores sin código conservan la clasificación HTTP previa.
  const explicito = typeof (e as any)?.code === 'string' || Boolean((e as any)?.uncertain);
  const reintentable = opts.frozen ? false : explicito ? !bloqueaReintento(code) && clasif.reintentable : clasif.reintentable;
  const patch: Record<string, unknown> = {
    estado: 'error',
    ultimo_error: clasif.tecnico,
    mensaje_usuario: clasif.mensajeUsuario,
    reintentable,
    proximo_intento_at: reintentable ? proximoIntento(intentos) : null,
  };
  if (opts.envio) {
    const prev = respuestaDe(opts.envio);
    patch.respuesta = {
      ...prev,
      error_code: code,
      crm_creacion: code === 'REMOTE_CREATION_UNCERTAIN' ? 'incierta' : (prev.crm_creacion ?? 'no_confirmada'),
    };
  }
  let q = admin.from('kommo_envios').update(patch);
  const token = opts.envio?._worker?.token;
  if (token) q = q.eq('estado', 'procesando').eq('respuesta->worker->>token', token);
  await q.eq('id', envioId);
  return clasif.mensajeUsuario;
}

/** Procesa una lista de envíos respetando el claim atómico y el fencing. */
export async function procesarLote(admin: any, ids: string[], opts: { modo?: ModoEnvio; userId?: string | null } = {}): Promise<any[]> {
  const resultados: any[] = [];
  for (const id of ids) {
    // Defensa inmediatamente antes de reclamar: anulados, mixtos o excluidos nunca se procesan
    // (ni en automático ni en manual_controlado), sin mutar la fila ni consumir intentos.
    const eleg = (await verificarElegibilidadEnvio(admin, id)) as { ok: boolean; code?: string; motivo?: string };
    if (!eleg.ok) {
      console.log(JSON.stringify({ evt: 'kommo_envio_no_elegible', envio_id: id, code: eleg.code }));
      resultados.push({ envio_id: id, ok: false, skipped: true, code: eleg.code, message: eleg.motivo });
      continue;
    }
    const envio = await claimEnvio(admin, id, opts);
    if (!envio) {
      resultados.push({ envio_id: id, ok: true, skipped: true, message: 'Envío ya procesado, en curso o sin intentos disponibles.' });
      continue;
    }
    // Revalidación tras el claim (anulación/NO_ENVIAR concurrente): se restaura la fila
    // exactamente como estaba, con fencing por token, y no hay efecto remoto.
    const re = (await verificarElegibilidadEnvio(admin, id)) as { ok: boolean; code?: string; motivo?: string };
    if (!re.ok) {
      await restaurarClaim(admin, envio);
      resultados.push({ envio_id: id, ok: false, skipped: true, code: re.code, message: re.motivo });
      continue;
    }
    try {
      const r = await procesarEnvio(admin, envio);
      resultados.push({ envio_id: id, modo: envio._worker?.modo, ...r });
    } catch (e) {
      const code = codigoError(e);
      console.error(JSON.stringify({ evt: 'kommo_envio_error', envio_id: id, code }));
      if (code === 'STALE_WORKER') {
        // Un worker antiguo nunca escribe el resultado: el dueño vigente decide.
        resultados.push({ envio_id: id, ok: false, code, message: 'Otro proceso tomó este envío.' });
        continue;
      }
      const message = await marcarError(admin, id, envio.intentos ?? 1, e, {
        frozen: envio._worker?.modo === 'manual_controlado', envio,
      });
      resultados.push({ envio_id: id, ok: false, code, message });
    }
  }
  return resultados;
}

/**
 * Devuelve a la cola los envíos colgados en "procesando" e INVALIDA al worker anterior
 * (nuevo token/generación). Los envíos manuales rescatados quedan congelados.
 */
export async function rescatarColgados(admin: any): Promise<number> {
  const limite = new Date(Date.now() - STUCK_MINUTES * 60_000).toISOString();
  const { data: colgados } = await admin
    .from('kommo_envios')
    .select('id, respuesta, ultimo_intento_at')
    .eq('estado', 'procesando')
    .lt('ultimo_intento_at', limite);
  let n = 0;
  for (const row of colgados ?? []) {
    const prev = respuestaDe(row);
    const manual = prev.worker?.modo === 'manual_controlado';
    const respuesta = { ...prev, worker: { token: null, generation: Number(prev.worker?.generation ?? 0) + 1, rescued_at: new Date().toISOString() }, error_code: 'STALE_WORKER' };
    const { data } = await admin
      .from('kommo_envios')
      .update({ estado: 'error', mensaje_usuario: manual ? 'El envío manual se interrumpió; queda congelado para revisión.' : 'El envío se interrumpió; habilitado para reintento.', reintentable: !manual, proximo_intento_at: null, respuesta })
      .eq('id', row.id)
      .eq('estado', 'procesando')
      .eq('ultimo_intento_at', row.ultimo_intento_at)
      .select('id');
    n += (data ?? []).length;
  }
  return n;
}

/** Ids de envíos listos para reintentar (respetando la espera creciente). */
export async function envíosPendientes(admin: any, max: number): Promise<string[]> {
  const ahora = new Date().toISOString();
  const { data, error } = await admin
    .from('kommo_envios')
    .select('id, numero_contrato, respuesta')
    .in('estado', ['pendiente', 'error'])
    .eq('reintentable', true)
    .lt('intentos', MAX_INTENTOS)
    .or(`proximo_intento_at.is.null,proximo_intento_at.lte.${ahora}`)
    .order('created_at', { ascending: true })
    .limit(Math.max(max * 5, 50));
  if (error) throw error;
  return await filtrarElegibles(admin, data ?? [], max);
}

/** Excluye del selector contratos anulados, mixtos y envíos marcados no_enviar. */
export async function filtrarElegibles(admin: any, filas: any[], max: number): Promise<string[]> {
  const estados = await estadosPorContrato(admin, filas.map((f) => f.numero_contrato));
  return filas
    .filter((f) => evaluarElegibilidad(estados.get(f.numero_contrato) ?? [], f.respuesta).ok)
    .slice(0, max)
    .map((f) => f.id);
}

/**
 * Adjunto idempotente del PDF al lead.
 * 1) Si el archivo YA figura adjunto, no se repite el PUT.
 * 2) Si el PUT responde 409 (ya existe), se verifica con el GET oficial;
 *    confirmado → éxito; no confirmado → error.
 * 3) Sin confirmación explícita tras el PUT → error (fail-closed).
 */
export async function adjuntarIdempotente(
  attach: (fileUuid: string) => Promise<void>,
  hasFile: (fileUuid: string) => Promise<boolean>,
  fileUuid: string,
): Promise<'ya_adjunto' | 'adjuntado' | 'adjuntado_tras_409'> {
  if (await hasFile(fileUuid)) return 'ya_adjunto';
  try {
    await attach(fileUuid);
  } catch (e) {
    if ((e as any)?.status === 409 && (await hasFile(fileUuid))) return 'adjuntado_tras_409';
    throw e;
  }
  if (!(await hasFile(fileUuid))) {
    throw new Error('Kommo aceptó la petición pero el PDF no aparece adjunto al lead. Revise el scope "Access to files".');
  }
  return 'adjuntado';
}
