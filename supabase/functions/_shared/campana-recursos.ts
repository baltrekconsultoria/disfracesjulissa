// Comercial V5 — verificación remota de solo lectura antes de la ejecución general.
import { CAMPANA_PLANTILLA_ID, CAMPANA_SALESBOT_ID, CAMPANA_TEXTO_APROBADO, REQUISITO_PLANTILLA_CAMPANA } from './campana-config.ts';
import { validarPlantilla } from './campana-kommo.ts';
import { KommoError, kommoFetch, normalizePhone, type KommoConfig } from './kommo.ts';

/** Bot de campañas activo y plantilla WABA aprobada para el canal, con el texto exacto aprobado. */
export function validarRecursosCampana(bot: any, plantilla: any): string | null {
  if (Number(bot?.id) !== CAMPANA_SALESBOT_ID || bot?.settings?.active !== true) return 'BOT_NO_DISPONIBLE';
  if (Number(plantilla?.id) !== CAMPANA_PLANTILLA_ID) return 'PLANTILLA_INEXISTENTE';
  return validarPlantilla(plantilla, REQUISITO_PLANTILLA_CAMPANA);
}
export async function verificarRecursosCampana(cfg: KommoConfig): Promise<string | null> {
  let bot: any = null;
  for (let page = 1; page <= 100; page++) {
    const { data } = await kommoFetch(cfg, `/api/v4/bots?limit=250&page=${page}`);
    if (!Array.isArray(data?._embedded?.items)) return 'BOT_RESPUESTA_INVALIDA';
    bot = data._embedded.items.find((b: any) => Number(b.id) === CAMPANA_SALESBOT_ID);
    if (bot || !data?._links?.next) break;
    if (page === 100) return 'BOT_PAGINACION_INCOMPLETA';
  }
  const p = await kommoFetch(cfg, `/api/v4/chats/templates/${CAMPANA_PLANTILLA_ID}?with=reviews`);
  return validarRecursosCampana(bot, p.data);
}
/** Huella con la que la interfaz liga la aprobación al texto aprobado (SHA-256 hex). */
export async function huellaTextoAprobado(): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(CAMPANA_TEXTO_APROBADO));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
}
export type VerificacionContacto = 'ok' | 'distinto' | 'no_disponible';
/** El contacto de Kommo debe existir y TODOS sus teléfonos deben ser el número consentido: el Salesbot escribe al contacto. */
export function telefonoContactoCoincide(contacto: any, id: number, telefono: string | null): boolean {
  const esperado = normalizePhone(telefono);
  if (!esperado || Number(contacto?.id) !== id || !Array.isArray(contacto?.custom_fields_values)) return false;
  const phones = contacto.custom_fields_values.filter((c: any) => c.field_code === 'PHONE')
    .flatMap((c: any) => Array.isArray(c.values) ? c.values.map((v: any) => normalizePhone(v.value)) : [null]);
  return phones.length > 0 && phones.every((p: string | null) => p === esperado);
}
export async function verificarContactoCampana(cfg: KommoConfig, id: number, telefono: string | null): Promise<VerificacionContacto> {
  try {
    const { status, data } = await kommoFetch(cfg, `/api/v4/contacts/${id}`);
    if (status === 204) return 'distinto';
    return telefonoContactoCoincide(data, id, telefono) ? 'ok' : 'distinto';
  } catch (e) {
    if (e instanceof KommoError && e.kind === 'http' && e.status === 404) return 'distinto';
    return 'no_disponible';
  }
}
