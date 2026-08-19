import { describe, it, expect } from 'vitest';
import { parseSkuText, phoneVariants } from '../../supabase/functions/_shared/prereserva';

describe('parseSkuText', () => {
  it('devuelve vacío para null/empty', () => {
    expect(parseSkuText(null)).toEqual([]);
    expect(parseSkuText('   ')).toEqual([]);
  });

  it('separa por coma, punto y coma, salto de línea y pipe', () => {
    expect(parseSkuText('dj-1, dj-2; dj-3\ndj-4|dj-5')).toEqual([
      'DJ-1', 'DJ-2', 'DJ-3', 'DJ-4', 'DJ-5',
    ]);
  });

  it('elimina duplicados manteniendo el orden', () => {
    expect(parseSkuText('dj-2, DJ-1, dj-2 , dj-1')).toEqual(['DJ-2', 'DJ-1']);
  });
});

describe('phoneVariants', () => {
  it('devuelve vacío sin dígitos', () => {
    expect(phoneVariants(null)).toEqual([]);
    expect(phoneVariants('abc')).toEqual([]);
  });

  it('genera variantes de móvil peruano', () => {
    expect(phoneVariants('987654321')).toEqual(['987654321', '51987654321', '+51987654321']);
    expect(phoneVariants('+51 987 654 321')).toEqual(['987654321', '51987654321', '+51987654321']);
  });

  it('no duplica variantes', () => {
    const v = phoneVariants('51987654321');
    expect(new Set(v).size).toBe(v.length);
  });

  it('teléfono fijo devuelve solo dígitos', () => {
    expect(phoneVariants('01-4567890')).toEqual(['014567890']);
  });
});
