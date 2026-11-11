import { describe, expect, it } from 'vitest';
import { consentimientoDesdeRespuesta, parseFechaCumpleanos } from '../../supabase/functions/_shared/cumpleanos';

describe('validación de cumpleaños DD/MM', () => {
  it.each(['01/01', '29/02', '31/12'])('acepta %s', (fecha) => {
    expect(parseFechaCumpleanos(fecha)?.texto).toBe(fecha);
  });

  it.each(['29/02/2000', '1/01', '01/1', '00/01', '31/04', '30/02', '32/01', '12-03', ''])('rechaza %s', (fecha) => {
    expect(parseFechaCumpleanos(fecha)).toBeNull();
  });

  it('no convierte “no gracias”/rechazo en baja general de marketing', () => {
    expect(consentimientoDesdeRespuesta('rechazo')).toBeNull();
    expect(consentimientoDesdeRespuesta('baja_marketing')).toBe('baja');
  });
});
