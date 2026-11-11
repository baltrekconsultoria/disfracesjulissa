export type RespuestaCumpleanos = 'fecha' | 'rechazo' | 'baja_marketing';

export type FechaCumpleanos = { dia: number; mes: number; texto: string };

/** Sólo acepta DD/MM. Se usa el año bisiesto 2000 exclusivamente para validar 29/02. */
export function parseFechaCumpleanos(value: string): FechaCumpleanos | null {
  const match = /^(\d{2})\/(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const dia = Number(match[1]);
  const mes = Number(match[2]);
  if (mes < 1 || mes > 12 || dia < 1) return null;
  const ultimoDia = new Date(Date.UTC(2000, mes, 0)).getUTCDate();
  if (dia > ultimoDia) return null;
  return { dia, mes, texto: `${match[1]}/${match[2]}` };
}

export function esRespuestaCumpleanos(value: unknown): value is RespuestaCumpleanos {
  return value === 'fecha' || value === 'rechazo' || value === 'baja_marketing';
}

/** No convierte expresiones ambiguas como “no gracias” en una baja promocional. */
export function consentimientoDesdeRespuesta(tipo: RespuestaCumpleanos): 'rechazado' | 'baja' | null {
  if (tipo === 'baja_marketing') return 'baja';
  return null;
}
