import { supabase } from '@/integrations/supabase/client';
import type { EstadoFlujo, EstadoDestinatario } from './campanasEjecucion';

// UI gates. The server keeps its own private switch (app_internal_config 'campanas_envio_habilitado'); these only hide/disable controls.
export const EJECUCION_GENERAL_UI_HABILITADA = true;
export const ENVIO_QA_UI_HABILITADO = false;
// Verified Kommo resources (mirror of supabase/functions/_shared/campana-config.ts).
export const QA_KOMMO = { salesbot: 209475, plantilla: 145739, plantillaNombre: 'dj_fidelizacion_clientes_v1', fuente: 31554, contacto: 76347399 } as const;
export const TEXTO_PLANTILLA_APROBADO =
  '¡Hola! 🎭\nEn Disfraces Julissa queremos seguir acompañándote en tus momentos especiales.\n' +
  'Descubre nuestros disfraces y novedades para tus próximas celebraciones. ✨\nEscríbenos para conocer más.\n' +
  'Si ya no deseas recibir nuestras novedades, responde BAJA.';

export type Accion = 'editar' | 'revision' | 'volver_borrador' | 'preparar' | 'aprobar' | 'programar' | 'ejecutar' | 'pausar' | 'reanudar' | 'cancelar' | 'archivar' | 'envio_qa' | 'continuar';
export type AccionUI = { accion: Accion; etiqueta: string; habilitada: boolean; motivo?: string };
/** envioHabilitado: null/undefined = todavía no se pudo consultar (se trata como apagado). */
export type Contexto = { esAdmin: boolean; audienciaPreparada: boolean; pendientes: number; aprobacionVigente: boolean; envioHabilitado?: boolean | null; trabajadorActivo?: boolean; bloqueo?: string | null };
const ETIQUETAS: Record<Accion, string> = {
  editar: 'Editar borrador', revision: 'Pasar a revisión', volver_borrador: 'Volver a borrador', preparar: 'Preparar audiencia', aprobar: 'Aprobar campaña',
  programar: 'Programar', ejecutar: 'Ejecutar campaña', pausar: 'Pausar', reanudar: 'Reanudar', cancelar: 'Cancelar campaña', archivar: 'Archivar', envio_qa: 'Envío controlado QA', continuar: 'Continuar procesamiento',
};
const POR_ESTADO: Record<EstadoFlujo, Accion[]> = {
  borrador: ['editar', 'revision', 'cancelar', 'archivar'], en_revision: ['preparar', 'aprobar', 'volver_borrador', 'editar', 'cancelar'],
  aprobada: ['ejecutar', 'editar', 'cancelar'], programada: ['ejecutar', 'editar', 'cancelar'], en_ejecucion: ['continuar', 'pausar', 'cancelar'],
  pausada: ['reanudar', 'cancelar'], cancelada: ['archivar'], finalizada: [], archivada: [],
};
export const ENVIO_APAGADO = 'El envío general de campañas está apagado. No se enviará nada hasta que se active tras la autorización del responsable.';
/** Códigos del servidor (transición, función de ejecución y trabajador) en lenguaje administrativo. */
export const CODIGOS_EJECUCION: Record<string, string> = {
  ENVIO_DESHABILITADO: ENVIO_APAGADO, APROBACION_INVALIDA: 'La aprobación no existe o quedó invalidada por un cambio. Vuelva a preparar y aprobar la campaña.',
  FUERA_DE_VIGENCIA: 'Hoy está fuera de las fechas de vigencia de la campaña. Para enviarla, edite las fechas y apruébela de nuevo.',
  PROMOCION_CAMBIO: 'La promoción vinculada cambió, está inactiva o venció después de la aprobación. Edite la campaña y apruébela de nuevo.',
  SIN_PENDIENTES: 'No hay destinatarios pendientes.', CAMPANA_CAMBIO: 'La campaña cambió mientras la revisaba. Se actualizó la información; vuelva a intentarlo.',
  DESTINATARIOS_CAMBIARON: 'La cantidad de destinatarios pendientes cambió desde que abrió la confirmación. Revise la cifra actualizada y confirme de nuevo. No se envió nada.',
  ESTADO_NO_PERMITIDO: 'La campaña ya no está en un estado que permita esta acción. Se actualizó la información.', ESTADO_NO_DISPONIBLE: 'No se pudo consultar el estado de la campaña. No se envió nada.',
  BOT_NO_DISPONIBLE: 'El Salesbot de campañas no está activo en Kommo. No se envió nada.', PLANTILLA_APROBACION_DISTINTA: 'La campaña se aprobó con una plantilla distinta de la vigente. Vuelva a aprobarla.',
  KOMMO_NO_DISPONIBLE: 'No se pudo verificar Kommo en este momento. Lo no enviado sigue pendiente; reanude más tarde.',
  KOMMO_HTTP_401: 'Kommo rechazó la conexión (credencial). La campaña se pausó; requiere revisión técnica.', KOMMO_HTTP_402: 'Kommo rechazó la solicitud por el estado de la cuenta. La campaña se pausó.',
  KOMMO_HTTP_403: 'Kommo rechazó la solicitud por permisos. La campaña se pausó; requiere revisión técnica.', KOMMO_LIMITE: 'Kommo limitó temporalmente las solicitudes. La campaña se pausó; reanude en unos minutos.',
  FALLOS_CONSECUTIVOS: 'Hubo varios resultados fallidos o inciertos seguidos. La campaña se pausó para revisión; los inciertos no se repiten.',
  SIN_AVANCE: 'El procesamiento no avanzaba y se pausó. Reanude; si se repite, requiere revisión técnica.', RESULTADO_NO_PERSISTIDO: 'No se pudo guardar un resultado; ese destinatario quedará como incierto y no se repetirá. La campaña se pausó.',
  CONFIRMACION_NO_DISPONIBLE: 'No se pudo completar la comprobación previa al envío. La campaña se pausó.', RESERVA_NO_DISPONIBLE: 'No se pudieron reservar destinatarios. La campaña se pausó.',
  TRABAJADOR_NO_INICIADO: 'La campaña quedó en ejecución, pero el procesamiento no arrancó. Pulse «Continuar procesamiento».',
  SIN_RESPUESTA: 'No se recibió respuesta del servidor. Revise el estado actualizado de la campaña antes de volver a intentarlo.',
  NO_ADMIN: 'Solo un administrador activo puede ejecutar campañas.', NO_AUTENTICADO: 'La sesión expiró. Inicie sesión de nuevo.', DATOS_INVALIDOS: 'Solicitud inválida.', NO_DISPONIBLE: 'El servicio no está disponible. Revise el estado actualizado de la campaña.',
  INICIADA: 'Ejecución iniciada.', REANUDADA: 'Ejecución reanudada.', LOTE_COMPLETO: 'Procesando por lotes.', FINALIZADA: 'Campaña finalizada: no quedan destinatarios pendientes.', EJECUCION_INICIADA: 'El servidor está procesando la campaña. Puede cerrar esta pestaña.',
};
export function mensajeEjecucion(codigo: string | null | undefined): string {
  if (!codigo) return '';
  if (codigo.startsWith('PLANTILLA_')) return CODIGOS_EJECUCION[codigo] ?? 'La plantilla aprobada de WhatsApp no está disponible o cambió en Kommo. No se envió nada.';
  return CODIGOS_EJECUCION[codigo] ?? `No se pudo completar la acción (${codigo}).`;
}
const ENVIO: Accion[] = ['ejecutar', 'reanudar', 'continuar'];
/** Mirrors transicion_campana_v5 / guardar_campana_v5; the server decides again on every call. */
export function accionesDisponibles(estado: EstadoFlujo, c: Contexto): AccionUI[] {
  if (!c.esAdmin) return [];
  return POR_ESTADO[estado].flatMap((accion) => {
    const a: AccionUI = { accion, etiqueta: ETIQUETAS[accion], habilitada: true };
    const no = (motivo: string) => [{ ...a, habilitada: false, motivo }];
    // «Continuar» solo aparece si la campaña sigue en ejecución con pendientes y ningún proceso del servidor la atiende.
    if (accion === 'continuar' && (c.trabajadorActivo !== false || c.pendientes === 0)) return [];
    if (accion === 'preparar' && c.audienciaPreparada) return no('La audiencia de esta versión ya está preparada.');
    if (accion === 'aprobar' && !c.audienciaPreparada) return no('Primero prepare la audiencia de esta versión.');
    if (accion === 'aprobar' && c.pendientes === 0) return no('No hay destinatarios habilitados: ningún cliente de la audiencia tiene consentimiento acreditado para su número actual, o todos están excluidos.');
    if (ENVIO.includes(accion)) {
      if (!c.aprobacionVigente) return no('La aprobación no existe o quedó invalidada por un cambio.');
      if (c.envioHabilitado == null) return no('Consultando si el envío general está habilitado…');
      if (!c.envioHabilitado) return no(ENVIO_APAGADO);
      if (c.bloqueo) return no(mensajeEjecucion(c.bloqueo));
      if (accion === 'ejecutar' && c.pendientes === 0) return no('No hay destinatarios pendientes.');
    }
    if (accion === 'editar' && estado !== 'borrador') return [{ ...a, motivo: 'Editar devuelve la campaña a borrador e invalida la aprobación y la audiencia preparada.' }];
    return [a];
  });
}

export type AccionEnvio = 'ejecutar' | 'reanudar' | 'continuar';
export type EstadoEjecucion = { envio_habilitado: boolean; frecuencia_dias: number; estado?: EstadoFlujo; revision?: number; trabajador_activo?: boolean;
  ultimo_codigo?: string | null; ultimo_at?: string | null; lotes?: number; bloqueo?: string | null; pendientes?: number; exclusiones?: Record<string, number> };
export type RespuestaEjecucion = { ok: boolean; codigo: string; pendientes?: number; trabajador?: boolean };
export type RecursosEjecucion = { ok: boolean; codigo: string; texto?: string };

export type ResultadoQA = { tipo: 'aceptada' | 'incierto' | 'rechazado' | 'bloqueado'; mensaje: string };
const BLOQUEOS: Record<string, string> = {
  NO_ADMIN: 'Solo un administrador activo puede ejecutar el envío QA.', QA_NO_AUTORIZADO: 'No existe una autorización QA vigente para esta campaña y este contacto, o venció.',
  AUDIENCIA_ILEGIBLE: 'No se pudo leer la audiencia; no se envió nada.', AUDIENCIA_NO_EXCLUSIVA: 'La audiencia debe tener exactamente un destinatario: el contacto QA autorizado.',
  YA_PROCESADO: 'Este destinatario ya fue procesado. No se reintenta.', SIN_DESTINATARIO: 'No hay destinatario disponible: envíos apagados, campaña no en ejecución o aprobación invalidada.',
  DESTINATARIO_FUERA_DE_QA: 'El destinatario reservado no es el autorizado; se bloqueó sin envío.', BLOQUEADO_ANTES_DE_ENVIO: 'La revalidación previa al envío lo bloqueó (autorización comercial o QA, teléfono, estado o aprobación).',
  NO_AUTENTICADO: 'La sesión expiró. Inicie sesión de nuevo.', DATOS_INVALIDOS: 'Solicitud inválida.', ENVIO_UI_DESHABILITADO: 'El envío controlado QA está deshabilitado.',
};
export function interpretarRespuestaQA(r: { estado?: string; codigo?: string } | null): ResultadoQA {
  if (r?.estado === 'solicitud_aceptada') return { tipo: 'aceptada', mensaje: 'Kommo aceptó la solicitud. Esto no confirma la entrega ni la lectura: Kommo no ofrece evidencia de entrega.' };
  if (r?.estado === 'incierto' || !r) return { tipo: 'incierto', mensaje: 'Resultado incierto: no se sabe si Kommo recibió la solicitud. No se reintentará; requiere conciliación manual.' };
  if (r.estado === 'error_definitivo') return { tipo: 'rechazado', mensaje: `Kommo rechazó la solicitud (${r.codigo ?? 'sin código'}). No se reintenta.` };
  return { tipo: 'bloqueado', mensaje: BLOQUEOS[r.codigo ?? ''] ?? `Envío bloqueado (${r.codigo ?? 'sin código'}). No se envió nada.` };
}

export async function huellaTexto(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
type Invoke = (body: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
type Ejecutar = (body: Record<string, unknown> | null) => Promise<{ data: unknown; error: unknown }>;
const sinEjecutor: Ejecutar = async () => ({ data: null, error: new Error('sin ejecutor') });
export function crearCicloCampanas(rpc: Rpc, invoke: Invoke, envioQAHabilitado = ENVIO_QA_UI_HABILITADO, ejecutar: Ejecutar = sinEjecutor) {
  const enCurso = new Map<string, Promise<unknown>>(); // single-flight per campaign: double clicks share one request
  function unico<T>(clave: string, f: () => Promise<T>): Promise<T> {
    const prev = enCurso.get(clave); if (prev) return prev as Promise<T>;
    const p = f().finally(() => enCurso.delete(clave)); enCurso.set(clave, p); return p;
  }
  async function llamar(name: string, args: Record<string, unknown>) {
    const { data, error } = await rpc(name, args); if (error) throw new Error(error.message); return data;
  }
  const transicion = (id: string, revision: number, estado: EstadoFlujo, programada: string | null = null) =>
    unico(id, () => llamar('transicion_campana_v5', { p_id: id, p_revision: revision, p_estado: estado, p_programada: programada }));
  return {
    transicion,
    preparar: (id: string, revision: number, clientes: string[]) => unico(id, async () => {
      if (!clientes.length) throw new Error('No hay clientes que cumplan los filtros.');
      return await llamar('preparar_destinatarios_v5', { p_id: id, p_revision: revision, p_clientes: clientes }) as number;
    }),
    aprobar: (id: string, revision: number) => unico(id, async () =>
      llamar('aprobar_campana_v5', { p_id: id, p_revision: revision, p_plantilla_id: QA_KOMMO.plantilla, p_plantilla_huella: await huellaTexto(TEXTO_PLANTILLA_APROBADO) })),
    indicadores: async (id: string) => (await llamar('indicadores_campana_v5', { p_id: id }) as { estado: EstadoDestinatario; total: number }[] ?? []).map((f) => ({ estado: f.estado, total: Number(f.total) })),
    /** Estado privado de ejecución (id nulo = solo interruptor general y límite de frecuencia). */
    estadoEjecucion: async (id: string | null) => await llamar('estado_ejecucion_campana_v5', { p_id: id }) as EstadoEjecucion,
    fijarFrecuencia: async (dias: number) => await llamar('fijar_frecuencia_campanas_v5', { p_dias: dias }) as number,
    /** Lectura: Salesbot activo y plantilla aprobada con el texto exacto, verificados en Kommo. */
    recursos: async (): Promise<RecursosEjecucion> => { const { data } = await ejecutar(null); return (data as RecursosEjecucion | null) ?? { ok: false, codigo: 'KOMMO_NO_DISPONIBLE' }; },
    /** Inicia, reanuda o continúa el procesamiento en el servidor. `confirmados` es la cifra que el administrador vio y aceptó. */
    ejecucion: (id: string, revision: number, accion: AccionEnvio, confirmados: number, confirmo: boolean): Promise<RespuestaEjecucion> => unico(`ejecucion:${id}`, async () => {
      if (!confirmo) throw new Error('Falta la confirmación explícita del envío.');
      const { data } = await ejecutar({ campana_id: id, revision, accion, destinatarios_confirmados: confirmados, confirmo: true });
      // Sin cuerpo no se sabe si el servidor llegó a iniciar: nunca se asume éxito ni fracaso.
      return (data as RespuestaEjecucion | null) ?? { ok: false, codigo: 'SIN_RESPUESTA' };
    }),
    envioQA: (id: string, confirmado: boolean): Promise<ResultadoQA> => unico(`qa:${id}`, async () => {
      if (!envioQAHabilitado) return interpretarRespuestaQA({ codigo: 'ENVIO_UI_DESHABILITADO' });
      if (!confirmado) throw new Error('Falta la confirmación explícita del destinatario.');
      const { data, error } = await invoke({ campana_id: id, kommo_contact_id: QA_KOMMO.contacto, confirmo_destinatario: true });
      // Network/timeout after sending: never assume failure — treat as uncertain.
      if (error && !data) return interpretarRespuestaQA(null);
      return interpretarRespuestaQA(data as { estado?: string; codigo?: string });
    }),
  };
}
export const cicloCampanas = crearCicloCampanas(
  (name, args) => supabase.rpc(name as 'transicion_campana_v5', args as never),
  (body) => supabase.functions.invoke('kommo-campana-manual', { body }),
  ENVIO_QA_UI_HABILITADO,
  async (body) => {
    const r = await supabase.functions.invoke('kommo-campana-ejecutar', body ? { body } : { method: 'GET' });
    // Un rechazo (409/403/…) llega como error con el cuerpo dentro: se lee para mostrar su código.
    const ctx = (r.error as { context?: { json?: () => Promise<unknown> } } | null)?.context;
    if (r.error && typeof ctx?.json === 'function') { try { return { data: await ctx.json(), error: null }; } catch { /* sin cuerpo legible */ } }
    return r;
  },
);
