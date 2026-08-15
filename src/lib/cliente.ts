export interface ClienteLike {
  nombre?: string | null;
  dni?: string | null;
  telefono?: string | null;
}

/** DNI peruano (8 dígitos) o CE/pasaporte alfanumérico de 8 a 12 caracteres. */
export function docValido(dni?: string | null): boolean {
  const v = (dni ?? "").trim().toUpperCase();
  if (!v) return false;
  if (/^0+$/.test(v)) return false; // 00000000 y similares
  if (/^\d+$/.test(v)) return v.length === 8;
  return /^[A-Z0-9]{8,12}$/.test(v);
}

export function telefonoValido(tel?: string | null): boolean {
  const v = (tel ?? "").replace(/\D/g, "");
  return v.length >= 7;
}

/** Motivos por los que la ficha del cliente está incompleta. Vacío = ficha completa. */
export function motivosFichaIncompleta(c?: ClienteLike | null): string[] {
  if (!c) return ["Sin cliente seleccionado"];
  const out: string[] = [];
  if (!(c.nombre ?? "").trim()) out.push("nombre");
  if (!docValido(c.dni)) out.push("DNI válido");
  if (!telefonoValido(c.telefono)) out.push("teléfono");
  return out;
}

export function clienteCompleto(c?: ClienteLike | null): boolean {
  return motivosFichaIncompleta(c).length === 0;
}
