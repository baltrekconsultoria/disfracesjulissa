import { describe, expect, it } from 'vitest';
import { RegistroSimulado, puedeAdministrarCampanas, simularAudiencia, validarBorrador, type Campana, type DestinatarioSimulado } from '@/lib/comercial/campanas';
import { audienciaSintetica } from '@/lib/comercial/campanasFixtures';
import { evaluarPromocion, type Promocion } from '@/lib/comercial/promociones';
import { usarCreacionTransaccional } from '@/lib/comercial/contratoTransaccional';

const promo: Promocion = { id: 'p', nombre: 'QA', tipo: 'cumpleanos', descuento_tipo: 'porcentaje', descuento_valor: 10, segmentos: [], vigencia_inicio: '2026-12-10', vigencia_fin: '2026-12-31', limite_por_cliente: 1, periodo_limite: 'anio', activo: true, version: 1 };
const campaña = (patch: Partial<Campana> = {}): Campana => ({ id: 'c', nombre: 'QA', descripcion: '', objetivo: 'QA', segmentos: [], meses: [], promocion: null, mensaje: '', plantilla: '', desde: '2026-12-10', hasta: '2026-12-31', programacion: '', estado: 'borrador', ...patch });
const cliente = (patch: Partial<DestinatarioSimulado> = {}) => ({ ...audienciaSintetica()[0], ...patch });
const motivos = (d: DestinatarioSimulado, c = campaña()) => simularAudiencia(c, [d], '2026-12-10').resultados[0].motivos;

describe('V5 segmentación y consentimiento', () => {
  it('ocasional autorizado es elegible sintético', () => expect(motivos(cliente())).toEqual([]));
  it('combina categoría y cumpleaños', () => expect(motivos(cliente(), campaña({ segmentos: ['vip'], meses: [10] }))).toEqual(['segmento', 'cumpleanos']));
  it('cumpleaños 05/10 coincide con octubre', () => expect(motivos(cliente({ cumpleanos: { dia: 5, mes: 10 } }), campaña({ meses: [10] }))).toEqual([]));
  it('29/02 válido sin año', () => expect(motivos(cliente({ cumpleanos: { dia: 29, mes: 2 } }), campaña({ meses: [2] }))).toEqual([]));
  it('fecha imposible se excluye', () => expect(motivos(cliente({ cumpleanos: { dia: 31, mes: 2 } }), campaña({ meses: [2] }))).toContain('cumpleanos'));
  it('cumpleaños ausente se excluye al filtrar', () => expect(motivos(cliente({ cumpleanos: null }), campaña({ meses: [12] }))).toContain('cumpleanos'));
  it('archivado se excluye', () => expect(motivos(cliente({ activo: false }))).toContain('archivado'));
  it.each(['excluido', 'pendiente_revision'] as const)('%s siempre se excluye incluso con promoción general', categoria => expect(motivos(cliente({ categoria }), campaña({ promocion: { ...promo, tipo: 'general' } }))).toContain('clasificacion'));
  it('identidad inconsistente se excluye', () => expect(motivos(cliente({ identidadVerificada: false }))).toContain('identidad'));
  it('sin contacto se excluye', () => expect(motivos(cliente({ contacto: null }))).toContain('identidad'));
  it('teléfono inválido se excluye', () => expect(motivos(cliente({ telefono: '123' }))).toContain('telefono'));
  it('contrato o cumpleaños no suple consentimiento ausente', () => expect(motivos(cliente({ consentimiento: { estado: 'ausente', evidencia: null, telefono: null } }))).toContain('consentimiento'));
  it('consentimiento revocado se excluye', () => expect(motivos(cliente({ consentimiento: { estado: 'revocado', evidencia: 'QA', telefono: cliente().telefono } }))).toContain('revocado'));
  it('sin evidencia no basta el flag otorgado', () => expect(motivos(cliente({ consentimiento: { estado: 'otorgado', evidencia: '', telefono: cliente().telefono } }))).toContain('consentimiento'));
  it('consentimiento de otro teléfono no autoriza', () => expect(motivos(cliente({ consentimiento: { estado: 'otorgado', evidencia: 'QA', telefono: '+51900000099' } }))).toContain('consentimiento'));
  it('todos los teléfonos compartidos se excluyen aunque uno esté archivado', () => {
    const d = cliente(); const r = simularAudiencia(campaña(), [d, cliente({ id: 'otro', contacto: 'otro', activo: false, telefono: d.telefono?.slice(3) })], '2026-12-10');
    expect(r.elegibles).toBe(0); expect(r.exclusiones.duplicado_telefono).toBe(2);
  });
  it('todos los contactos duplicados se excluyen', () => expect(simularAudiencia(campaña(), [cliente(), cliente({ id: 'otro', telefono: '+51900000099' })], '2026-12-10').exclusiones.duplicado_contacto).toBe(2));
  it('todos los clientes duplicados se excluyen', () => expect(simularAudiencia(campaña(), [cliente(), cliente()], '2026-12-10').exclusiones.duplicado_cliente).toBe(2));
  it('resumen cuenta personas una vez y motivos múltiples', () => { const r = simularAudiencia(campaña(), audienciaSintetica(), '2026-12-10'); expect(r.seleccionados).toBe(10); expect(r.elegibles).toBe(2); expect(r.excluidos).toBe(8); });
});

describe('V5 promociones sin alterar reglas V4', () => {
  it('inactiva se excluye', () => expect(motivos(cliente(), campaña({ promocion: { ...promo, activo: false } }))).toContain('promocion'));
  it('vencida se excluye', () => expect(motivos(cliente(), campaña({ promocion: { ...promo, vigencia_fin: '2026-12-09' } }))).toContain('promocion'));
  it('version cambió se excluye', () => expect(simularAudiencia(campaña({ promocion: promo }), [cliente()], '2026-12-10', { ...promo, version: 2 }).exclusiones.version).toBe(1));
  it('promoción desapareció se excluye', () => expect(simularAudiencia(campaña({ promocion: promo }), [cliente()], '2026-12-10', null).exclusiones.version).toBe(1));
  it.each(['vip', 'ocasional', 'regular'] as const)('reutiliza elegibilidad V4 para %s', categoria => { const d = cliente({ categoria }); const p = { ...promo, segmentos: ['vip', 'ocasional'] }; expect(simularAudiencia(campaña({ promocion: p }), [d], '2026-12-10').elegibles === 1).toBe(evaluarPromocion(p, { categoria, cumpleanos: d.cumpleanos, usos: [] }, new Date('2026-12-10T12:00:00-05:00')).elegible); });
  it('un contrato sin promoción no usa el registro V4', () => expect(usarCreacionTransaccional(null)).toBe(false));
});

describe('V5 borradores, permisos y ledger solo sintético', () => {
  it('solo admin con sesión resuelta', () => { expect(puedeAdministrarCampanas(true, false)).toBe(true); expect(puedeAdministrarCampanas(false, false)).toBe(false); expect(puedeAdministrarCampanas(true, true)).toBe(false); });
  it('no admite activación', () => expect(validarBorrador(campaña({ estado: 'aprobada' }))).not.toBeNull());
  it('no admite fechas inexistentes', () => expect(validarBorrador(campaña({ desde: '2026-02-31' }))).not.toBeNull());
  it('no programa fuera de vigencia', () => expect(validarBorrador(campaña({ programacion: '2027-01-01T10:00' }))).not.toBeNull());
  it('borrador válido', () => expect(validarBorrador(campaña())).toBeNull());
  it.each(['pausada', 'cancelada', 'borrador'] as const)('estado %s impide reserva simulada', estado => expect(new RegistroSimulado().reservar('c', 'd', estado)).toBe(false));
  it('dos tareas concurrentes reservan una sola clave sintética', async () => { const r = new RegistroSimulado(); const results = await Promise.all([Promise.resolve().then(() => r.reservar('c', 'd', 'en_ejecucion')), Promise.resolve().then(() => r.reservar('c', 'd', 'en_ejecucion'))]); expect(results.filter(Boolean)).toHaveLength(1); });
  it('aceptación no es entrega', () => { const r = new RegistroSimulado(); r.reservar('c', 'd', 'en_ejecucion'); r.resolver('c', 'd', 'aceptada'); expect(r.indicadores()).toEqual({ aceptadas: 1, entregadas: 0, errores: 0, inciertas: 0 }); });
  it('entrega sin evidencia queda incierta', () => { const r = new RegistroSimulado(); r.reservar('c', 'd', 'en_ejecucion'); r.resolver('c', 'd', 'entregada'); expect(r.indicadores().inciertas).toBe(1); expect(r.indicadores().entregadas).toBe(0); });
  it('entrega acreditada cuenta', () => { const r = new RegistroSimulado(); r.reservar('c', 'd', 'en_ejecucion'); r.resolver('c', 'd', 'entregada', true); expect(r.indicadores().entregadas).toBe(1); });
  it.each(['error', 'incierta'] as const)('%s no reintenta automáticamente', resultado => { const r = new RegistroSimulado(); r.reservar('c', 'd', 'en_ejecucion'); r.resolver('c', 'd', resultado); expect(r.reservar('c', 'd', 'en_ejecucion')).toBe(false); expect(r.indicadores()[resultado === 'error' ? 'errores' : 'inciertas']).toBe(1); });
});