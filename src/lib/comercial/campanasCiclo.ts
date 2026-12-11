import { supabase } from '@/integrations/supabase/client';
import type { EstadoFlujo, EstadoDestinatario } from './campanasEjecucion';

// UI gates. The server keeps its own switches (app_internal_config + function constant); these only hide/disable controls.
export const EJECUCION_GENERAL_UI_HABILITADA = false;
export const ENVIO_QA_UI_HABILITADO = false;
// Verified Kommo resources (mirror of supabase/functions/_shared/campana-config.ts).
export const QA_KOMMO = { salesbot: 209475, plantilla: 145739, plantillaNombre: 'dj_fidelizacion_clientes_v1', fuente: 31554, contacto: 76347399 } as const;
export const TEXTO_PLANTILLA_APROBADO =
  '¡Hola! 🎭\nEn Disfraces Julissa queremos seguir acompañándote en tus momentos especiales.\n' +
  'Descubre nuestros disfraces y novedades para tus próximas celebraciones. ✨\nEscríbenos para conocer más.\n' +
  'Si ya no deseas recibir nuestras novedades, responde BAJA.';

export type Accion = 'editar' | 'revision' | 'volver_borrador' | 'preparar' | 'aprobar' | 'programar' | 'ejecutar' | 'pausar' | 'reanudar' | 'cancelar' | 'archivar' | 'envio_qa';
export type AccionUI = { accion: Accion; etiqueta: string; habilitada: boolean; motivo?: string };
export type Contexto = { esAdmin: boolean; audienciaPreparada: boolean; pendientes: number; aprobacionVigente: boolean };
const ETIQUETAS: Record<Accion, string> = {
  editar: 'Editar borrador', revision: 'Pasar a revisión', volver_borrador: 'Volver a borrador', preparar: 'Preparar audiencia', aprobar: 'Aprobar campaña',
  programar: 'Programar', ejecutar: 'Ejecutar', pausar: 'Pausar', reanudar: 'Reanudar', cancelar: 'Cancelar campaña', archivar: 'Archivar', envio_qa: 'Envío controlado QA',
};
const POR_ESTADO: Record<EstadoFlujo, Accion[]> = {
  borrador: ['editar', 'revision', 'cancelar', 'archivar'], en_revision: ['preparar', 'aprobar', 'volver_borrador', 'editar', 'cancelar'],
  aprobada: ['programar', 'editar', 'cancelar'], programada: ['ejecutar', 'editar', 'cancelar'], en_ejecucion: ['envio_qa', 'pausar', 'cancelar'],
  pausada: ['reanudar', 'cancelar'], cancelada: ['archivar'], finalizada: [], archivada: [],
};
const BLOQUEO_GENERAL = 'La programación y la ejecución general siguen deshabilitadas hasta una autorización posterior.';
/** Mirrors transicion_campana_v5 / guardar_campana_v5; the server decides again on every call. */
export function accionesDisponibles(estado: EstadoFlujo, c: Contexto): AccionUI[] {
  if (!c.esAdmin) return [];
  return POR_ESTADO[estado].map((accion) => {
    const a: AccionUI = { accion, etiqueta: ETIQUETAS[accion], habilitada: true };
    const no = (motivo: string) => ({ ...a, habilitada: false, motivo });
    if (accion === 'preparar' && c.audienciaPreparada) return no('La audiencia de esta versión ya está preparada.');
    if (accion === 'aprobar' && !c.audienciaPreparada) return no('Primero prepare la audiencia de esta versión.');
    if (accion === 'aprobar' && c.pendientes === 0) return no('No hay destinatarios habilitados: falta consentimiento comercial o autorización QA exclusiva, o todos están excluidos.');
    if ((accion === 'programar' || accion === 'ejecutar' || accion === 'reanudar') && !c.aprobacionVigente) return no('La aprobación no existe o quedó invalidada por un cambio.');
    if (accion === 'programar' || accion === 'ejecutar' || accion === 'reanudar') return EJECUCION_GENERAL_UI_HABILITADA ? a : no(BLOQUEO_GENERAL);
    if (accion === 'envio_qa' && !ENVIO_QA_UI_HABILITADO) return no('El envío controlado QA está deshabilitado hasta una autorización posterior.');
    if (accion === 'editar' && estado !== 'borrador') return { ...a, motivo: 'Editar devuelve la campaña a borrador e invalida la aprobación y la audiencia preparada.' };
    return a;
  });
}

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
export function crearCicloCampanas(rpc: Rpc, invoke: Invoke, envioQAHabilitado = ENVIO_QA_UI_HABILITADO) {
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
);
