// Parsing rule recovered from PR #5; dates contain no year.
export type Cumpleanos = { dia: number; mes: number; texto: string };
export function parseCumpleanos(value: string): Cumpleanos | null {
  const match = /^(\d{2})\/(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const dia = Number(match[1]);
  const mes = Number(match[2]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > new Date(Date.UTC(2000, mes, 0)).getUTCDate()) return null;
  return { dia, mes, texto: `${match[1]}/${match[2]}` };
}
