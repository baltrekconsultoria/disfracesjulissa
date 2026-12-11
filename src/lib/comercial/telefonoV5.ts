import { normalizarTelefonoE164 } from '@/lib/telefono';

/** V5 mirrors its private SQL normalizer without changing historical/shared phone policy. */
export function normalizarTelefonoV5(valor?: string | null): string | null {
  const v = (valor ?? '').trim();
  if (!v || v.length > 80 || !/^\+?[0-9 ().-]+$/.test(v)) return null;
  if ((v.match(/\(/g) ?? []).length !== (v.match(/\)/g) ?? []).length) return null;
  const digits = v.replace(/[^0-9]/g, '');
  if (!v.startsWith('+')) {
    let local = digits;
    if (local.length === 12 && local.startsWith('051')) local = local.slice(3);
    else if (local.length === 11 && local.startsWith('51')) local = local.slice(2);
    return /^9[0-9]{8}$/.test(local) ? `+51${local}` : null;
  }
  if (!/^[1-9][0-9]{7,14}$/.test(digits)) return null;
  const canonico = normalizarTelefonoE164(v);
  // Never guess/remove a foreign national trunk prefix or extract a number from text.
  return canonico === `+${digits}` ? canonico : null;
}
