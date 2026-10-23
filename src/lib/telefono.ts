/**
 * Validación y normalización internacional de teléfonos (Fase 2F-4Z).
 *
 * Política única frontend/backend:
 * - Perú (predeterminado): celular de 9 dígitos que empieza en 9, con o sin prefijo 51/+51.
 * - Extranjero: número válido según el plan de numeración del país seleccionado
 *   (libphonenumber-js) o E.164 explícito con «+».
 * - Se guarda siempre en formato E.164 (ej. +51987654321, +14155552671).
 * - Los teléfonos históricos no se modifican masivamente; se validan al editar o firmar.
 */
import {
  parsePhoneNumberFromString,
  getCountries,
  getCountryCallingCode,
  type CountryCode,
} from "libphonenumber-js/min";

export const PAIS_DEFECTO: CountryCode = "PE";

/**
 * Normaliza a E.164. Devuelve null si el número no es válido.
 * Compatibilidad histórica peruana: 9XXXXXXXX, 519XXXXXXXX, 0519XXXXXXXX y +519XXXXXXXX
 * producen exactamente +519XXXXXXXX.
 */
export function normalizarTelefonoE164(valor?: string | null, pais: CountryCode = PAIS_DEFECTO): string | null {
  const v = (valor ?? "").trim();
  if (!v) return null;
  const digits = v.replace(/\D/g, "");
  if (!digits) return null;

  // Móvil peruano histórico sin «+»: 9 dígitos empezando en 9 (con prefijo 51 u 051).
  if (!v.startsWith("+")) {
    let local = digits;
    if (local.length === 12 && local.startsWith("051")) local = local.slice(3);
    else if (local.length === 11 && local.startsWith("51")) local = local.slice(2);
    if (/^9\d{8}$/.test(local)) return `+51${local}`;
  }

  // Validación por plan de numeración del país (o del propio número si trae «+»).
  const parsed = parsePhoneNumberFromString(v, v.startsWith("+") ? undefined : pais);
  if (parsed) return parsed.isValid() ? parsed.number : null;

  // E.164 explícito con «+» que la biblioteca no alcanzó a interpretar: forma 8–15 dígitos.
  if (v.startsWith("+") && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return null;
}

/** true si el teléfono es válido bajo la política única (Perú por defecto). */
export function telefonoValidoE164(valor?: string | null, pais: CountryCode = PAIS_DEFECTO): boolean {
  return normalizarTelefonoE164(valor, pais) !== null;
}

/** Mensaje claro de error para el operador; null si el teléfono es válido. */
export function mensajeErrorTelefono(valor?: string | null, pais: CountryCode = PAIS_DEFECTO): string | null {
  const v = (valor ?? "").trim();
  if (!v) return "Ingrese el teléfono del cliente.";
  if (normalizarTelefonoE164(v, pais)) return null;
  const digits = v.replace(/\D/g, "");
  if (pais === "PE" && !v.startsWith("+")) {
    if (digits.length === 8) {
      return "Al celular peruano le falta un dígito: deben ser 9 y empezar en 9 (ej. 987654321).";
    }
    return "El celular peruano debe tener 9 dígitos y empezar en 9. Si es extranjero, elija el país y escriba el número con su prefijo.";
  }
  return "El número no es válido para el país seleccionado. Revise el número o elija el país correcto.";
}

/** Detecta el país de un valor guardado (E.164). Por defecto Perú. */
export function detectarPais(valor?: string | null): CountryCode {
  const v = (valor ?? "").trim();
  if (!v.startsWith("+")) return PAIS_DEFECTO;
  const parsed = parsePhoneNumberFromString(v);
  return (parsed?.country as CountryCode | undefined) ?? PAIS_DEFECTO;
}

/** Número nacional para mostrar en el campo (sin prefijo de país). */
export function numeroNacional(valor?: string | null, pais: CountryCode = PAIS_DEFECTO): string {
  const v = (valor ?? "").trim();
  if (!v) return "";
  const parsed = parsePhoneNumberFromString(v, v.startsWith("+") ? undefined : pais);
  return parsed ? parsed.nationalNumber : v;
}

export interface PaisTelefono {
  codigo: CountryCode;
  nombre: string;
  prefijo: string;
}

let cachePaises: PaisTelefono[] | null = null;

/** Lista de países para el selector, en español, con Perú primero. */
export function listaPaises(): PaisTelefono[] {
  if (cachePaises) return cachePaises;
  const nombres = new Intl.DisplayNames(["es"], { type: "region" });
  cachePaises = getCountries()
    .map((codigo) => ({
      codigo,
      nombre: nombres.of(codigo) ?? codigo,
      prefijo: `+${getCountryCallingCode(codigo)}`,
    }))
    .sort((a, b) =>
      a.codigo === PAIS_DEFECTO ? -1 : b.codigo === PAIS_DEFECTO ? 1 : a.nombre.localeCompare(b.nombre, "es"),
    );
  return cachePaises;
}

/**
 * Variantes para buscar clientes por teléfono considerando el histórico mezclado
 * (algunos guardados como 987654321, otros como +51987654321).
 */
export function variantesTelefonoBusqueda(valor?: string | null): string[] {
  const v = (valor ?? "").trim();
  const digits = v.replace(/\D/g, "");
  if (!digits) return [];
  const out: string[] = [];
  const push = (x: string) => { if (x && !out.includes(x)) out.push(x); };

  let local = digits;
  if (local.length === 12 && local.startsWith("051")) local = local.slice(3);
  else if (local.length === 11 && local.startsWith("51")) local = local.slice(2);

  if (/^9\d{8}$/.test(local)) {
    push(local);
    push(`51${local}`);
    push(`+51${local}`);
  } else if (v.startsWith("+")) {
    push(`+${digits}`);
    push(digits);
  } else {
    push(digits);
  }
  return out;
}
