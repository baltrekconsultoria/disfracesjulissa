/**
 * Utilidades de fecha calendario para el módulo de Alquileres.
 *
 * Las fechas `fecha_recoge` / `fecha_devuelve` se eligen en inputs `type="date"`
 * (valor `YYYY-MM-DD`) y se guardan como ISO UTC (`YYYY-MM-DDT00:00:00Z`).
 * Formatearlas con `new Date(...)` las convierte a hora local y en zonas con
 * desfase negativo (p. ej. Perú, UTC-5) muestra el día anterior.
 *
 * Estas funciones extraen la parte de fecha del texto, igual que el criterio ya
 * usado en `ContractPDF.ts` (`fmtFechaSeleccionada`), sin ningún shift horario.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/** Devuelve `YYYY-MM-DD` a partir de un ISO/fecha calendario, o "" si no aplica. */
export function fechaCalendarioISO(d?: string | null): string {
  if (!d) return "";
  const m = String(d).match(ISO_DATE);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

/**
 * Formatea una fecha calendario como `dd/MM/yyyy` sin conversión de zona horaria.
 * Si el valor no tiene forma de fecha ISO, cae al formateo local estándar.
 */
export function fmtFechaCalendario(d?: string | null, fallback = "—"): string {
  if (!d) return fallback;
  const m = String(d).match(ISO_DATE);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const parsed = new Date(d);
  if (isNaN(parsed.getTime())) return fallback;
  const dd = String(parsed.getDate()).padStart(2, "0");
  const mm = String(parsed.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${parsed.getFullYear()}`;
}

/** Timezone de negocio: toda fecha calendario se evalúa en Perú. */
export const TZ_NEGOCIO = "America/Lima";

/**
 * Devuelve la fecha calendario de negocio (`YYYY-MM-DD`) en `America/Lima`,
 * independiente del timezone del navegador/servidor.
 */
export function hoyNegocioISO(ahora: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ_NEGOCIO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(ahora);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Suma N días a una fecha calendario `YYYY-MM-DD` sin shifts horarios. */
export function sumarDiasCalendario(fecha: string, dias: number): string {
  const base = fechaCalendarioISO(fecha);
  if (!base) return "";
  const [y, m, d] = base.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  utc.setUTCDate(utc.getUTCDate() + dias);
  const mm = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(utc.getUTCDate()).padStart(2, "0");
  return `${utc.getUTCFullYear()}-${mm}-${dd}`;
}

/**
 * Rango de días calendario en Lima → límites ISO UTC [desde, hastaExclusivo).
 * Lima es UTC-5 sin horario de verano: 00:00 Lima = 05:00 UTC.
 */
export function rangoFechasLima(desde: string, hasta: string): { desde: string; hastaExclusivo: string } | null {
  let a = fechaCalendarioISO(desde);
  let b = fechaCalendarioISO(hasta);
  if (!a || !b) return null;
  if (b < a) [a, b] = [b, a];
  const fin = sumarDiasCalendario(b, 1);
  return { desde: `${a}T05:00:00.000Z`, hastaExclusivo: `${fin}T05:00:00.000Z` };
}
