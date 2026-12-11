// V5: pure simulation only. No network, persistence or outbound adapter.
import type { Categoria } from './clasificacion';
import { evaluarPromocion, type Promocion, type UsoPrevio } from './promociones';
import { normalizarTelefonoV5 as normalizarTelefonoE164 } from './telefonoV5';
import { parseCumpleanos } from './cumpleanos';

export const ESTADOS_CAMPANA = ['borrador', 'aprobada', 'programada', 'en_ejecucion', 'pausada', 'completada', 'cancelada'] as const;
export type EstadoCampana = typeof ESTADOS_CAMPANA[number];
export type Campana = {
  id: string; nombre: string; descripcion: string; objetivo: string;
  segmentos: Categoria[]; meses: number[]; promocion: Promocion | null;
  mensaje: string; plantilla: string; desde: string; hasta: string; programacion: string;
  estado: EstadoCampana;
};
export type DestinatarioSimulado = {
  id: string; etiqueta: string; activo: boolean; categoria: Categoria;
  contacto: string | null; telefono: string | null; identidadVerificada: boolean;
  cumpleanos: { dia: number; mes: number } | null; usos: UsoPrevio[];
  consentimiento: { estado: 'ausente' | 'otorgado' | 'revocado'; evidencia: string | null; telefono: string | null };
};
export const MOTIVOS_CAMPANA: Record<string, string> = {
  archivado: 'Cliente archivado', clasificacion: 'Excluido o pendiente de revisión',
  segmento: 'Fuera de los segmentos', cumpleanos: 'Cumpleaños ausente o fuera del filtro',
  identidad: 'Identidad no verificada', telefono: 'Teléfono inválido',
  consentimiento: 'Sin autorización promocional verificable', revocado: 'Consentimiento revocado',
  duplicado_cliente: 'Cliente repetido', duplicado_contacto: 'Contacto compartido', duplicado_telefono: 'Teléfono compartido',
  promocion: 'Promoción no elegible', version: 'Versión de promoción cambió', vigencia: 'Fuera de vigencia de campaña',
};

export function puedeAdministrarCampanas(isAdmin: boolean, cargando: boolean) { return isAdmin && !cargando; }

export function validarBorrador(c: Campana): string | null {
  if (!c.nombre.trim() || !c.objetivo.trim()) return 'Complete nombre y objetivo.';
  const fechaValida = (s: string) => { const date = new Date(`${s}T12:00:00Z`); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === s; };
  if (!fechaValida(c.desde) || !fechaValida(c.hasta) || c.desde > c.hasta) return 'Revise la vigencia.';
  if (c.programacion && (c.programacion.slice(0, 10) < c.desde || c.programacion.slice(0, 10) > c.hasta)) return 'La programación debe estar dentro de la vigencia.';
  if (c.estado !== 'borrador') return 'Solo se permiten borradores en esta etapa.';
  return null;
}

/** Every collision is excluded (not first-wins), including collisions outside filters. */
export function simularAudiencia(c: Campana, universo: DestinatarioSimulado[], fecha: string, promocionActual: Promocion | null = c.promocion) {
  const contar = (keys: (string | null)[]) => {
    const counts = new Map<string, number>();
    keys.forEach(k => { if (k) counts.set(k, (counts.get(k) ?? 0) + 1); });
    return counts;
  };
  const ids = contar(universo.map(d => d.id));
  const contacts = contar(universo.map(d => d.contacto));
  const phones = contar(universo.map(d => normalizarTelefonoE164(d.telefono)));
  const ahora = new Date(`${fecha}T12:00:00-05:00`);
  const resultados = universo.map(d => {
    const motivos: string[] = [];
    const phone = normalizarTelefonoE164(d.telefono);
    if (!d.activo || d.categoria === 'archivado') motivos.push('archivado');
    if (['excluido', 'pendiente_revision'].includes(d.categoria)) motivos.push('clasificacion');
    if (c.segmentos.length && !c.segmentos.includes(d.categoria)) motivos.push('segmento');
    if (c.meses.length && (!d.cumpleanos || !parseCumpleanos(`${String(d.cumpleanos.dia).padStart(2, '0')}/${String(d.cumpleanos.mes).padStart(2, '0')}`) || !c.meses.includes(d.cumpleanos.mes))) motivos.push('cumpleanos');
    if (!d.identidadVerificada || !d.contacto) motivos.push('identidad');
    if (!phone) motivos.push('telefono');
    if (d.consentimiento.estado === 'revocado') motivos.push('revocado');
    else if (d.consentimiento.estado !== 'otorgado' || !d.consentimiento.evidencia?.trim() || !phone || normalizarTelefonoE164(d.consentimiento.telefono) !== phone) motivos.push('consentimiento');
    if ((ids.get(d.id) ?? 0) > 1) motivos.push('duplicado_cliente');
    if (d.contacto && (contacts.get(d.contacto) ?? 0) > 1) motivos.push('duplicado_contacto');
    if (phone && (phones.get(phone) ?? 0) > 1) motivos.push('duplicado_telefono');
    if (fecha < c.desde || fecha > c.hasta || Number.isNaN(ahora.getTime())) motivos.push('vigencia');
    if (c.promocion) {
      if (!promocionActual || promocionActual.id !== c.promocion.id || promocionActual.version !== c.promocion.version) motivos.push('version');
      else if (!evaluarPromocion(promocionActual, { categoria: d.categoria, cumpleanos: d.cumpleanos, usos: d.usos }, ahora).elegible) motivos.push('promocion');
    }
    return { etiqueta: d.etiqueta, motivos, elegible: motivos.length === 0 };
  });
  const exclusiones: Record<string, number> = {};
  resultados.forEach(r => r.motivos.forEach(m => { exclusiones[m] = (exclusiones[m] ?? 0) + 1; }));
  return { seleccionados: resultados.length, elegibles: resultados.filter(r => r.elegible).length, excluidos: resultados.filter(r => !r.elegible).length, exclusiones, resultados };
}

// Synthetic ledger models future CAS/unique constraints; NEVER used to contact Kommo.
export type ResultadoSimulado = 'aceptada' | 'entregada' | 'error' | 'incierta';
export class RegistroSimulado {
  private claves = new Map<string, ResultadoSimulado>();
  reservar(campana: string, destinatario: string, estado: EstadoCampana) {
    const key = JSON.stringify([campana, destinatario]);
    if (estado !== 'en_ejecucion' || this.claves.has(key)) return false;
    this.claves.set(key, 'incierta'); return true;
  }
  resolver(campana: string, destinatario: string, resultado: ResultadoSimulado, evidenciaEntrega = false) {
    const key = JSON.stringify([campana, destinatario]);
    if (!this.claves.has(key)) return false;
    this.claves.set(key, resultado === 'entregada' && !evidenciaEntrega ? 'incierta' : resultado); return true;
  }
  indicadores() {
    const values = [...this.claves.values()];
    return { aceptadas: values.filter(v => v === 'aceptada').length, entregadas: values.filter(v => v === 'entregada').length, errores: values.filter(v => v === 'error').length, inciertas: values.filter(v => v === 'incierta').length };
  }
}