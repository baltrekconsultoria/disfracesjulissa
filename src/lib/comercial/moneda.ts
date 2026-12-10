/** Amounts arrive as decimal strings from PostgreSQL; never convert to float. */
export function formatSoles(value: string | null): string {
  if (typeof value !== 'string' || !/^-?\d+(?:\.\d{1,2})?$/.test(value)) return 'No disponible';
  const negative = value.startsWith('-');
  const [integer, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const normalized = integer.replace(/^0+(?=\d)/, '');
  return `${negative ? '-' : ''}S/ ${normalized.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction.padEnd(2, '0')}`;
}
