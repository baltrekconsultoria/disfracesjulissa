import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { prepareQaAttempt, type QaAttemptStore } from '../../supabase/functions/_shared/kommo-cumpleanos-qa';

function store(insertResult: 'inserted' | 'duplicate' | 'failed') {
  const insert = vi.fn(async () => insertResult);
  const markContinuation = vi.fn(async () => undefined);
  return { insert, markContinuation } satisfies QaAttemptStore;
}

const attempt = { id: '00000000-0000-4000-8000-000000000001', leadId: 91, fingerprint: 'f'.repeat(64) };

describe('preparación aislada de intentos QA', () => {
  it('inicia A: persiste antes de continuar y deja el intento abierto sólo tras 202', async () => {
    const db = store('inserted'); const continueBot = vi.fn(async () => 'continued' as const);
    await expect(prepareQaAttempt(attempt, db, continueBot, () => '2026-11-12T18:00:00.000Z')).resolves.toBe('prepared');
    expect(db.insert).toHaveBeenCalledWith(attempt);
    expect(continueBot).toHaveBeenCalledWith(attempt.id);
    expect(db.markContinuation).toHaveBeenCalledWith({ id: attempt.id, state: 'abierto', continuedAt: '2026-11-12T18:00:00.000Z', errorCode: null });
    expect(db.insert.mock.invocationCallOrder[0]).toBeLessThan(continueBot.mock.invocationCallOrder[0]);
  });

  it('rechaza B mientras A está abierto mediante la restricción única del repositorio', async () => {
    const db = store('duplicate'); const continueBot = vi.fn(async () => 'continued' as const);
    await expect(prepareQaAttempt(attempt, db, continueBot)).resolves.toBe('duplicate_or_open');
    expect(continueBot).not.toHaveBeenCalled();
    expect(db.markContinuation).not.toHaveBeenCalled();
  });

  it('no continúa si la persistencia de A falla', async () => {
    const db = store('failed'); const continueBot = vi.fn(async () => 'continued' as const);
    await expect(prepareQaAttempt(attempt, db, continueBot)).resolves.toBe('persist_failed');
    expect(continueBot).not.toHaveBeenCalled();
  });

  it('marca continuación incierta y nunca intenta cerrarla automáticamente', async () => {
    const db = store('inserted'); const continueBot = vi.fn(async () => 'unknown' as const);
    await expect(prepareQaAttempt(attempt, db, continueBot)).resolves.toBe('continuation_uncertain');
    expect(db.markContinuation).toHaveBeenCalledWith({ id: attempt.id, state: 'continuacion_incierta', continuedAt: null, errorCode: 'CONTINUATION_UNKNOWN' });
  });

  it('mantiene el endpoint como preparación autenticada, no como cierre administrativo', () => {
    const source = readFileSync('supabase/functions/kommo-cumpleanos-qa-preparar/index.ts', 'utf8');
    expect(source).toContain('verifyKommoSalesbotJwt');
    expect(source).toContain('qaPrepareAllowed');
    expect(source).toContain('prepareQaAttempt');
    expect(source).not.toContain('cerrar_kommo_cumpleanos_qa_intento');
  });
});
