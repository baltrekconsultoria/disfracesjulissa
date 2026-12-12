import { describe, expect, it } from 'vitest';
import { indicadorAceptacionInconsistente, mensajeProcesamiento, motivoBloqueoVentana, ventanaVigente, type VentanaQa } from '@/lib/comercial/ventanaQa';

describe('resultado de solicitud QA tras recarga', () => {
  const aceptado: VentanaQa = { estado_actual: 'consumida', habilitada: false, puede_abrir: false, bloqueo_procesamiento: true, proceso_estado: 'aceptado', motivo: 'REVISION_ADMINISTRATIVA_REQUERIDA' };
  it('distingue la aceptación del bloqueo sin permitir otro intento', () => {
    expect(motivoBloqueoVentana(aceptado, false)).toMatch(/Kommo aceptó/);
    expect(mensajeProcesamiento({ fase: 'aceptado' })).toMatch(/No acredita entrega/);
    expect(ventanaVigente(aceptado)).toBe(false);
  });
  it('detecta discrepancia sin convertirla en aceptación ni ocultar errores de lectura', () => {
    expect(indicadorAceptacionInconsistente(aceptado, 0)).toBe(true);
    expect(indicadorAceptacionInconsistente(aceptado, null)).toBe(false);
    expect(indicadorAceptacionInconsistente(aceptado, 1)).toBe(false);
  });
});
