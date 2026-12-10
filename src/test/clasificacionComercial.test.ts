import { describe, it, expect } from 'vitest';
import { vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { contarPorCategoria, explicarCategoria } from '@/lib/comercial/clasificacion';

describe('clasificación comercial', () => {
  it('las tarjetas no cuentan archivados y cubren todas las categorías', () => {
    const r = contarPorCategoria([{ categoria: 'vip' }, { categoria: 'nuevo' }, { categoria: 'nuevo' }, { categoria: 'archivado' }]);
    expect(r.vip).toBe(1); expect(r.nuevo).toBe(2);
    expect(Object.values(r).reduce((a, b) => a + b, 0)).toBe(3);
  });
  it('explica el motivo de revisión', () => {
    expect(explicarCategoria({ categoria: 'pendiente_revision', contratos_total: 246, contratos_12m: 246, motivos_revision: ['volumen_atipico'] })).toContain('volumen atípico');
  });
  it('ocasional distingue único contrato antiguo de historial previo', () => {
    expect(explicarCategoria({ categoria: 'ocasional', contratos_total: 1, contratos_12m: 1, motivos_revision: [] })).toContain('más de 90 días');
    expect(explicarCategoria({ categoria: 'ocasional', contratos_total: 3, contratos_12m: 1, motivos_revision: [] })).toContain('anteriores');
  });
});
