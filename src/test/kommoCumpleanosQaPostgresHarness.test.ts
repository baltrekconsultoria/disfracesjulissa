import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const harness = readFileSync('scripts/test-kommo-cumpleanos-qa-postgres.mjs', 'utf8');

describe('harness PostgreSQL aislado de cumpleaños QA', () => {
  it('se niega a tocar una base no desechable y no crea roles globales', () => {
    expect(harness).toContain("confirmation !== 'DISFRACES_JULISSA_QA_IT'");
    expect(harness).toContain('^disfracesjulissa_qa_it_[a-z0-9_]+$');
    expect(harness).toContain('database is not empty');
    expect(harness).toContain('required Supabase roles are missing');
    expect(harness).not.toContain('CREATE ROLE');
  });

  it('cubre RLS, rollback de auditoría y dos transacciones concurrentes', () => {
    expect(harness).toContain("for (const role of ['anon', 'authenticated'])");
    expect(harness).toContain('QA_IT_AUDIT_FAILURE');
    expect(harness).toContain('failed audit did not roll back attempt closure');
    expect(harness).toContain('first.begin');
    expect(harness).toContain('second.begin');
    expect(harness).toContain('concurrent closure was not serialized/idempotent');
  });
});
