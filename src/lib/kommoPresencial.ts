import type { DeteccionLead, VinculoLead } from './kommoLead';

export type ContactoPresencial =
  | { tipo: 'sin_candidatos' }
  | { tipo: 'unico'; contact_id: number }
  | { tipo: 'ambiguo' | 'conflicto'; candidatos: number[] };

export function interpretarContactoPresencial(data: any): ContactoPresencial | null {
  const c = data?.contacto;
  if (c?.tipo === 'unico' && Number.isSafeInteger(c.contact_id) && c.contact_id > 0) return c;
  if (c?.tipo === 'sin_candidatos' || c?.tipo === 'ambiguo' || c?.tipo === 'conflicto') return c;
  return null;
}

export function bloqueoCrmPresencial(opts: {
  cargando: boolean; contacto: ContactoPresencial | null; deteccion: DeteccionLead | null;
  vinculo: VinculoLead; origen: 'local' | 'kommo';
}): string | null {
  if (opts.cargando) return 'Estamos verificando el cliente en Kommo.';
  if (opts.deteccion?.tipo === 'error') return 'No se pudo verificar Kommo. Tus datos locales se conservan. Intenta de nuevo.';
  if (opts.contacto?.tipo === 'ambiguo' || opts.contacto?.tipo === 'conflicto') {
    return 'Encontramos más de una identidad posible en Kommo. Revisa el cliente antes de continuar con la vinculación CRM.';
  }
  if (opts.deteccion?.tipo === 'unico' && (opts.origen !== 'kommo' || opts.vinculo.estado !== 'valido' ||
      opts.vinculo.lead.lead_id !== opts.deteccion.lead.lead_id)) {
    return 'El Lead único identificado debe mantenerse y verificarse para este alquiler.';
  }
  if (opts.deteccion?.tipo === 'varios' && (opts.origen !== 'kommo' || opts.vinculo.estado !== 'valido' ||
      !opts.deteccion.candidatos.some((c) => opts.vinculo.estado === 'valido' && c.lead_id === opts.vinculo.lead.lead_id))) {
    return 'Este cliente tiene varios Leads abiertos en Kommo. Selecciona el Lead correspondiente antes de confirmar el alquiler.';
  }
  return null;
}