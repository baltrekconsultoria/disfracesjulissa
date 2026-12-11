// Comercial V5 — identificadores verificados por lectura en Kommo el 11/12/2026. No habilitan envíos.
import type { RequisitoPlantilla } from './campana-kommo.ts';

/** Salesbot «DJ - Campañas promocionales V5» (GET /api/v4/bots). */
export const CAMPANA_SALESBOT_ID = 209475;
/** Plantilla WABA «dj_fidelizacion_clientes_v1», aprobada para la fuente 31554 (GET /chats/templates/145739?with=reviews). */
export const CAMPANA_PLANTILLA_ID = 145739;
export const CAMPANA_SOURCE_ID = 31554;
/** Salesbot V3 de cumpleaños: nunca debe usarse para campañas. */
export const SALESBOT_CUMPLEANOS_V3_ID = 209417;

export const CAMPANA_TEXTO_APROBADO =
  '¡Hola! 🎭\nEn Disfraces Julissa queremos seguir acompañándote en tus momentos especiales.\n' +
  'Descubre nuestros disfraces y novedades para tus próximas celebraciones. ✨\nEscríbenos para conocer más.\n' +
  'Si ya no deseas recibir nuestras novedades, responde BAJA.';

export const REQUISITO_PLANTILLA_CAMPANA: RequisitoPlantilla = {
  sourceId: CAMPANA_SOURCE_ID, idioma: 'es', categoria: 'MARKETING', variablesPermitidas: [], textoAprobado: CAMPANA_TEXTO_APROBADO,
};
