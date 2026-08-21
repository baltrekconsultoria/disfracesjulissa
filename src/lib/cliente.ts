export interface ClienteLike {
  nombre?: string | null;
  dni?: string | null;
  telefono?: string | null;
}

/**
 * Documento de identificación del cliente:
 * - DNI peruano (8 dígitos) y documentos numéricos legados de 7 dígitos.
 * - RUC (11 dígitos) para empresas / razón social.
 * - CE o pasaporte alfanumérico de 8 a 12 caracteres.
 */
export function docValido(dni?: string | null): boolean {
  const v = (dni ?? "").trim().toUpperCase();
  if (!v) return false;
  if (/^0+$/.test(v)) return false; // 00000000, 00000000000 y similares
  if (/^\d+$/.test(v)) return v.length === 7 || v.length === 8 || v.length === 11;
  return /^[A-Z0-9]{8,12}$/.test(v);
}

/** Normaliza el documento tal como se guarda: sin espacios y en mayúscula. */
export function normalizarDoc(dni?: string | null): string {
  return (dni ?? "").replace(/\s+/g, "").toUpperCase();
}

/** Etiqueta única para el documento del cliente (no aplica a tipos de garantía). */
export const DOC_CLIENTE_LABEL = "DNI / CE / RUC";


export function telefonoValido(tel?: string | null): boolean {
  const v = (tel ?? "").replace(/\D/g, "");
  return v.length >= 7;
}

/** Motivos por los que la ficha del cliente está incompleta. Vacío = ficha completa. */
export function motivosFichaIncompleta(c?: ClienteLike | null): string[] {
  if (!c) return ["Sin cliente seleccionado"];
  const out: string[] = [];
  if (!(c.nombre ?? "").trim()) out.push("nombre");
  if (!docValido(c.dni)) out.push("documento válido (DNI / CE / RUC)");
  if (!telefonoValido(c.telefono)) out.push("teléfono");
  return out;
}

export function clienteCompleto(c?: ClienteLike | null): boolean {
  return motivosFichaIncompleta(c).length === 0;
}
