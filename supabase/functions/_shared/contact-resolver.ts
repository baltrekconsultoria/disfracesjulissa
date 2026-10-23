/** Shared read-only identity resolver. Ports keep API access mockable and prevent cycles. */
export interface ContactIdentity { kommo_contact_id?: number | null; dni?: string | null; telefono?: string | null }
export type ContactResolution =
  | { tipo: 'sin_candidatos' }
  | { tipo: 'unico'; contact_id: number }
  | { tipo: 'ambiguo' | 'conflicto'; candidatos: number[] };
export interface ContactResolverPorts {
  get: (id: number) => Promise<unknown>;
  search: (query: string) => Promise<unknown[]>;
  normalizePhone: (value?: string | null) => string | null;
  dniFieldId: number;
}
export const normalizeDocument = (value?: string | null) => (value ?? '').replace(/\s+/g, '').toUpperCase();

/**
 * Variantes de búsqueda de un teléfono ya normalizado (E.164) en Kommo.
 * La búsqueda de Kommo es por coincidencia parcial: el local de 9 dígitos ya
 * cubre los formatos 51XXXXXXXXX y +51XXXXXXXXX del histórico. El extranjero
 * incluye los dígitos sin «+». Nunca recorta prefijos ajenos.
 */
export function phoneSearchVariants(phone: string | null): string[] {
  if (!phone) return [];
  const digits = phone.replace(/\D/g, '');
  const out = [phone];
  if (phone.startsWith('+51') && digits.length === 11) out.push(digits.slice(2));
  else if (phone.startsWith('+')) out.push(digits);
  return [...new Set(out)];
}

export function classifyContactCandidates(documentIds: number[], phoneIds: number[]): ContactResolution {
  const docs = [...new Set(documentIds)];
  const phones = [...new Set(phoneIds)];
  const candidatos = [...new Set([...docs, ...phones])];
  if (docs.length > 1 || phones.length > 1) return { tipo: 'ambiguo', candidatos };
  if (docs.length === 1 && phones.length === 1 && docs[0] !== phones[0]) return { tipo: 'conflicto', candidatos };
  if (candidatos.length === 1) return { tipo: 'unico', contact_id: candidatos[0] };
  return { tipo: 'sin_candidatos' };
}

function values(contact: any, matches: (field: any) => boolean): string[] {
  return (Array.isArray(contact?.custom_fields_values) ? contact.custom_fields_values : [])
    .filter(matches).flatMap((field: any) => Array.isArray(field.values) ? field.values : [])
    .map((entry: any) => String(entry?.value ?? ''));
}

export async function resolveContactIdentity(input: ContactIdentity, ports: ContactResolverPorts): Promise<ContactResolution> {
  if (input.kommo_contact_id != null) {
    const contact = await ports.get(input.kommo_contact_id) as any;
    if (contact?.is_deleted || Number(contact?.id) !== input.kommo_contact_id) {
      throw new Error('El Contacto Kommo vinculado no está disponible. Revisa la identidad; no se creará otro contacto.');
    }
    return { tipo: 'unico', contact_id: input.kommo_contact_id };
  }
  const dni = normalizeDocument(input.dni);
  const phone = ports.normalizePhone(input.telefono);
  const queries = [...new Set([dni, ...phoneSearchVariants(phone)].filter((q): q is string => !!q))];
  const contacts = (await Promise.all(queries.map(ports.search))).flat() as any[];
  const valid = contacts.filter((c) => Number.isSafeInteger(Number(c?.id)) && Number(c.id) > 0 && !c.is_deleted);
  const docs = dni ? valid.filter((c) => values(c, (f) => Number(f.field_id) === ports.dniFieldId)
    .some((v) => normalizeDocument(v) === dni)).map((c) => Number(c.id)) : [];
  const phones = phone ? valid.filter((c) => values(c, (f) => String(f.field_code).toUpperCase() === 'PHONE')
    .some((v) => ports.normalizePhone(v) === phone)).map((c) => Number(c.id)) : [];
  return classifyContactCandidates(docs, phones);
}