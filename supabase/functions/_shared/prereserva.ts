// Utilidades puras para la conversión de prereservas Kommo -> reserva real.
// Sin dependencias de Deno ni Supabase: 100% testeables en local.

/**
 * Separa un texto de SKUs por coma, punto y coma, salto de línea o `|`.
 * Trim, uppercase, elimina vacíos y duplicados manteniendo el orden.
 */
export function parseSkuText(text: string | null | undefined): string[] {
  if (!text) return [];
  const partes = String(text).split(/[,;\n\r|]+/);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of partes) {
    const sku = p.trim().toUpperCase();
    if (!sku || seen.has(sku)) continue;
    seen.add(sku);
    out.push(sku);
  }
  return out;
}

/**
 * Variantes deterministas de un teléfono para búsqueda de clientes.
 * Para móviles peruanos (9 dígitos empezando en 9) devuelve local, 51+local y +51+local.
 * Para otros formatos devuelve solo los dígitos normalizados (si existen).
 */
export function phoneVariants(phone: string | null | undefined): string[] {
  if (!phone) return [];
  const hadPlus = String(phone).trim().startsWith('+');
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return [];

  let local = digits;
  if (local.length === 11 && local.startsWith('51')) local = local.slice(2);
  if (local.length === 12 && local.startsWith('051')) local = local.slice(3);

  const out: string[] = [];
  const push = (v: string) => { if (v && !out.includes(v)) out.push(v); };

  if (/^9\d{8}$/.test(local)) {
    push(local);
    push(`51${local}`);
    push(`+51${local}`);
  } else if (hadPlus && digits.length >= 8 && digits.length <= 15) {
    // E.164 extranjero explícito: buscar con y sin «+».
    push(digits);
    push(`+${digits}`);
  } else {
    push(digits);
  }
  return out;
}
