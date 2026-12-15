// V5 execution model (mirror of the campaign SQL: 02_campanas_ejecucion + 09_ejecucion_general). Installed in production.
export const COLA_CAMPANAS_INSTALADA = true;
export const ESTADOS_FLUJO = ['borrador', 'en_revision', 'aprobada', 'programada', 'en_ejecucion', 'pausada', 'cancelada', 'finalizada', 'archivada'] as const;
export type EstadoFlujo = typeof ESTADOS_FLUJO[number];
const TRANSICIONES: Record<EstadoFlujo, EstadoFlujo[]> = {
  borrador: ['en_revision', 'archivada'], en_revision: ['borrador', 'cancelada'], aprobada: ['programada', 'en_ejecucion', 'cancelada'],
  programada: ['aprobada', 'en_ejecucion', 'cancelada'], en_ejecucion: ['pausada', 'finalizada', 'cancelada'],
  pausada: ['en_ejecucion', 'finalizada', 'cancelada'], cancelada: ['archivada'], finalizada: [], archivada: [],
};
export function transicionPermitida(de: EstadoFlujo, a: EstadoFlujo, envioHabilitado: boolean, aprobacionVigente: boolean): boolean {
  if (!TRANSICIONES[de].includes(a)) return false;
  if ((a === 'programada' || a === 'en_ejecucion') && !aprobacionVigente) return false;
  if (a === 'en_ejecucion' && !envioHabilitado) return false;
  return true;
}
export const ESTADOS_DESTINATARIO = ['pendiente', 'procesando', 'solicitud_aceptada', 'entrega_acreditada', 'error_definitivo', 'incierto', 'excluido', 'cancelado'] as const;
export type EstadoDestinatario = typeof ESTADOS_DESTINATARIO[number];
export const ETIQUETAS_DESTINATARIO: Record<EstadoDestinatario, string> = {
  pendiente: 'Pendientes', procesando: 'En proceso', solicitud_aceptada: 'Solicitudes aceptadas por Kommo (no es entrega)',
  entrega_acreditada: 'Entregas acreditadas', error_definitivo: 'Errores definitivos', incierto: 'Resultados inciertos (sin reintento)',
  excluido: 'Excluidos', cancelado: 'Cancelados',
};
export function indicadoresCampana(filas: { estado: EstadoDestinatario; total: number }[]) {
  const base = Object.fromEntries(ESTADOS_DESTINATARIO.map((e) => [e, 0])) as Record<EstadoDestinatario, number>;
  for (const f of filas) base[f.estado] += f.total;
  const preparados = ESTADOS_DESTINATARIO.filter((e) => e !== 'excluido').reduce((s, e) => s + base[e], 0);
  return { ...base, preparados };
}

/** Motivos con los que el servidor excluye a un destinatario al preparar, reservar o justo antes de enviar. */
export const MOTIVOS_EXCLUSION_ENVIO: Record<string, string> = {
  archivado: 'Cliente archivado', identidad: 'Sin contacto vinculado en Kommo', contacto_cambio: 'El contacto de Kommo cambió', telefono: 'Teléfono inválido',
  telefono_cambio: 'El teléfono cambió desde la aprobación', baja: 'Número con BAJA registrada', duplicado_telefono: 'Teléfono compartido con otro cliente',
  duplicado_contacto: 'Contacto de Kommo compartido con otro cliente', consentimiento: 'Sin consentimiento acreditado para el número actual', revocado: 'Consentimiento revocado',
  consentimiento_cambio: 'El consentimiento cambió desde la aprobación', clasificacion: 'Excluido o pendiente de revisión comercial', segmento: 'Ya no pertenece a los segmentos de la campaña',
  duplicado_envio: 'Ya tiene una solicitud en esta campaña', frecuencia: 'Recibió otra campaña dentro del límite de frecuencia', qa_consumida: 'Autorización de prueba ya utilizada', sin_motivo: 'Sin motivo registrado',
};
