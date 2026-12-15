import type { Consentimiento } from './consentimientoPromocional';
import { normalizarTelefonoV5 } from './telefonoV5';

/** Presentación de la ficha comercial. No decide elegibilidad: el servidor revalida cada envío. */
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Valor de un control fecha-hora (hora de Perú, sin horario de verano) → ISO 8601 con zona. */
export function fechaHoraLimaAIso(local: string): string {
  return LOCAL.test(local) ? `${local}:00-05:00` : '';
}
/** Momento actual en hora de Perú con el formato de un control fecha-hora. */
export function ahoraLimaLocal(ahora = new Date()): string {
  return new Date(ahora.getTime() - 5 * 3600_000).toISOString().slice(0, 16);
}
export function fmtFechaHoraLima(valor?: string | null): string {
  if (!valor) return 'Sin registrar';
  const fecha = new Date(valor);
  if (!Number.isFinite(fecha.getTime())) return 'Sin registrar';
  return new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(fecha);
}

export type EstadoConsentimiento = { clave: 'baja' | 'sin_registro' | 'revocado' | 'otro_numero' | 'vigente'; etiqueta: string; detalle: string; vigente: boolean };
/** Resume el último registro frente al número actual; mismo orden que la segmentación de campañas. */
export function estadoConsentimiento(historial: Pick<Consentimiento, 'revision' | 'estado' | 'telefono'>[], telefonoActual: string | null | undefined, conBaja: boolean): EstadoConsentimiento {
  if (conBaja) return { clave: 'baja', etiqueta: 'Bloqueado por BAJA', detalle: 'El cliente solicitó no recibir comunicaciones comerciales. No se le envían campañas.', vigente: false };
  const ultimo = [...historial].sort((a, b) => b.revision - a.revision)[0];
  if (!ultimo) return { clave: 'sin_registro', etiqueta: 'Sin consentimiento registrado', detalle: 'El cliente no recibe campañas hasta registrar su autorización con evidencia.', vigente: false };
  if (ultimo.estado === 'revocado') return { clave: 'revocado', etiqueta: 'Revocado', detalle: 'El cliente retiró su autorización. No se le envían campañas.', vigente: false };
  const actual = normalizarTelefonoV5(telefonoActual);
  if (!actual || normalizarTelefonoV5(ultimo.telefono) !== actual) return { clave: 'otro_numero', etiqueta: 'Autorizado para otro número', detalle: 'La autorización corresponde a un número distinto del teléfono actual de la ficha. No se le envían campañas hasta registrar la autorización del número actual.', vigente: false };
  return { clave: 'vigente', etiqueta: 'Autorizado', detalle: 'Autorización registrada para el teléfono actual. Se vuelve a comprobar antes de cada envío.', vigente: true };
}

export const DIAS_MINIMOS_FRECUENCIA = 90;
/** Evita anualizar historiales muy recientes (p. ej. dos contratos el mismo día = 365,25 por año). */
export function presentarFrecuencia(m: { contratos_validos: number; primera_operacion: string | null; frecuencia_anual: number }, hoy: string): { valor: string; nota: string } {
  if (!m.primera_operacion || !m.contratos_validos) return { valor: 'Sin contratos', nota: 'Aún no hay contratos válidos' };
  const dias = Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${m.primera_operacion.slice(0, 10)}T00:00:00Z`)) / 86_400_000) + 1;
  if (!Number.isFinite(dias) || dias < DIAS_MINIMOS_FRECUENCIA) return { valor: 'Historial reciente', nota: `Se estima a partir de ${DIAS_MINIMOS_FRECUENCIA} días de historial (lleva ${Math.max(1, dias || 1)})` };
  return { valor: `${Number(m.frecuencia_anual).toLocaleString('es-PE', { maximumFractionDigits: 1 })} por año`, nota: 'Promedio desde la primera operación' };
}
