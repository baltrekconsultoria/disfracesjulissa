import type { DestinatarioSimulado } from './campanas';

export function audienciaSintetica(): DestinatarioSimulado[] {
  const base = (n: number): DestinatarioSimulado => ({
    id: `sintetico-${n}`, etiqueta: `QA ${String(n).padStart(2, '0')}`, activo: true, categoria: 'ocasional',
    contacto: `contacto-sintetico-${n}`, telefono: `+519000000${String(n).padStart(2, '0')}`,
    identidadVerificada: true, cumpleanos: { dia: 10, mes: 12 }, usos: [],
    consentimiento: { estado: 'otorgado', evidencia: 'EVIDENCIA SINTÉTICA — NO ES CONSENTIMIENTO REAL', telefono: `+519000000${String(n).padStart(2, '0')}` },
  });
  const rows = Array.from({ length: 10 }, (_, i) => base(i + 1));
  rows[1].categoria = 'vip'; rows[2].activo = false; rows[3].categoria = 'excluido';
  rows[4].categoria = 'pendiente_revision'; rows[5].consentimiento.estado = 'ausente';
  rows[6].consentimiento.estado = 'revocado'; rows[7].identidadVerificada = false;
  rows[8].telefono = rows[9].telefono;
  return rows;
}