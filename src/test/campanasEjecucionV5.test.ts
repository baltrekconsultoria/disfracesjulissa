import { describe, expect, it } from 'vitest';
import { COLA_CAMPANAS_INSTALADA, indicadoresCampana, transicionPermitida } from '@/lib/comercial/campanasEjecucion';

describe('V5 flujo de campañas', () => {
  it('cola instalada en producción', () => expect(COLA_CAMPANAS_INSTALADA).toBe(true));
  it('una campaña aprobada se ejecuta directamente solo con interruptor y aprobación', () => { expect(transicionPermitida('aprobada', 'en_ejecucion', true, true)).toBe(true); expect(transicionPermitida('aprobada', 'en_ejecucion', false, true)).toBe(false); expect(transicionPermitida('aprobada', 'en_ejecucion', true, false)).toBe(false); });
  it('no se ejecuta sin interruptor global aunque haya aprobación', () => expect(transicionPermitida('programada', 'en_ejecucion', false, true)).toBe(false));
  it('no se programa sin aprobación vigente', () => expect(transicionPermitida('aprobada', 'programada', true, false)).toBe(false));
  it('borrador no salta a aprobada', () => expect(transicionPermitida('borrador', 'aprobada', true, true)).toBe(false));
  it('pausa y reanudación', () => {
    expect(transicionPermitida('en_ejecucion', 'pausada', false, false)).toBe(true);
    expect(transicionPermitida('pausada', 'en_ejecucion', false, true)).toBe(false);
  });
  it('finalizada es terminal', () => expect(transicionPermitida('finalizada', 'cancelada', true, true)).toBe(false));
  it('indicadores separan aceptadas de entregadas', () => {
    const r = indicadoresCampana([{ estado: 'solicitud_aceptada', total: 3 }, { estado: 'excluido', total: 2 }, { estado: 'incierto', total: 1 }]);
    expect(r.solicitud_aceptada).toBe(3); expect(r.entrega_acreditada).toBe(0); expect(r.preparados).toBe(4); expect(r.excluido).toBe(2);
  });
});
