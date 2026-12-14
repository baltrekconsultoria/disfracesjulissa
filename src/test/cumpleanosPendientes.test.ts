import { describe, it, expect } from 'vitest';
import { contarIndicadores, puedeConfirmar, enlaceLead } from '@/lib/comercial/cumpleanosPendientes';

const cand = { estado: 'respuesta_candidata', respuesta_dia: 15, respuesta_mes: 12 };
describe('Cumpleaños pendientes V3', () => {
  it('cuenta indicadores por grupo', () => {
    expect(contarIndicadores([{ estado: 'bot_iniciado' }, { estado: 'preparada' }, cand, { estado: 'confirmada' }, { estado: 'omitida' }, { estado: 'vencida' }, { estado: 'cancelada' }]))
      .toEqual({ pendientes: 2, candidatas: 1, confirmadas: 1, omitidas: 1, vencidas: 1 });
  });
  it('un usuario operativo no puede confirmar', () => expect(puedeConfirmar(cand, false, false)).toBe(false));
  it('un administrador confirma una respuesta candidata', () => expect(puedeConfirmar(cand, true, false)).toBe(true));
  it('nunca sobrescribe un cumpleaños registrado', () => expect(puedeConfirmar(cand, true, true)).toBe(false));
  it('no confirma solicitudes sin respuesta', () => expect(puedeConfirmar({ estado: 'bot_iniciado' }, true, false)).toBe(false));
  it('enlace al Lead solo con ID numérico', () => {
    expect(enlaceLead('https://x.kommo.com', 66146041)).toBe('https://x.kommo.com/leads/detail/66146041');
    expect(enlaceLead(null, 1)).toBeNull();
  });
});
