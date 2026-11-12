import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync('supabase/migrations/20261112140000_kommo_cumpleanos_qa_intentos.sql', 'utf8');

describe('contrato SQL de cierre de intentos QA', () => {
  it('declara cerrado como terminal con evidencia obligatoria y auditoría append-only', () => {
    expect(migration).toContain("'continuacion_incierta','cerrado'");
    expect(migration).toContain("estado = 'cerrado' AND cerrado_at IS NOT NULL AND cerrado_por IS NOT NULL AND motivo_cierre IS NOT NULL");
    expect(migration).toContain('CREATE TABLE public.kommo_cumpleanos_qa_intento_transiciones');
    expect(migration).toContain("UNIQUE (intento_id, estado_anterior, estado_nuevo)");
    expect(migration).toContain('BEFORE UPDATE OR DELETE ON public.kommo_cumpleanos_qa_intento_transiciones');
    expect(migration).toContain('QA_ATTEMPT_AUDIT_APPEND_ONLY');
    expect(migration).toContain('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  });

  it('usa un cierre CAS transaccional y hace repetición exacta idempotente', () => {
    expect(migration).toContain('FOR UPDATE;');
    expect(migration).toContain("WHERE intento.id = v_intento.id AND intento.kommo_lead_id = p_kommo_lead_id AND intento.estado = 'abierto'");
    expect(migration).toContain("'already_closed'::text");
    expect(migration).toContain('INSERT INTO public.kommo_cumpleanos_qa_intento_transiciones');
  });

  it('rechaza UUID inexistente, Lead ajeno, parámetros contradictorios e incertidumbre', () => {
    for (const code of ['QA_ATTEMPT_NOT_FOUND', 'QA_ATTEMPT_LEAD_MISMATCH', 'QA_CLOSE_CONTRADICTORY_PARAMETERS', 'QA_ATTEMPT_RECONCILIATION_REQUIRED']) {
      expect(migration).toContain(code);
    }
  });

  it('no concede tablas, secuencia ni RPC administrativa a anon/authenticated', () => {
    expect(migration).toContain('ENABLE ROW LEVEL SECURITY');
    expect(migration).toContain('REVOKE ALL ON public.kommo_cumpleanos_qa_intento_transiciones FROM PUBLIC, anon, authenticated');
    expect(migration).toContain('REVOKE ALL ON SEQUENCE public.kommo_cumpleanos_qa_intento_transiciones_id_seq FROM PUBLIC, anon, authenticated');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.cerrar_kommo_cumpleanos_qa_intento(uuid, bigint, text, text) FROM PUBLIC, anon, authenticated');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.cerrar_kommo_cumpleanos_qa_intento(uuid, bigint, text, text) TO service_role');
    expect(migration).toContain('SET search_path = pg_catalog, public');
  });
});
