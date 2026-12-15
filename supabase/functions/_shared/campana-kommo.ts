// Comercial V5 — adaptador de campañas hacia Kommo.
// Kommo es el único emisor de WhatsApp (Salesbot con plantilla aprobada). Lovable nunca habla con Meta.
import type { KommoConfig } from './kommo.ts';

/** Kommo no expone acuse de entrega por mensaje (events solo da id/talk_id; talks.is_read es del operador). */
export const ENTREGA_VERIFICABLE = false;

export type ResultadoEnvio = 'solicitud_aceptada' | 'error_definitivo' | 'incierto' | 'pendiente';
export type Clasificacion = { estado: ResultadoEnvio; codigo: string; no_recibido?: boolean };

/** HTTP 202 = tarea aceptada por Kommo; nunca acredita entrega. Sin reintento automático si es incierto. */
export function clasificarLanzamiento(r: { status?: number; error?: 'timeout' | 'network' }): Clasificacion {
  if (r.error === 'timeout') return { estado: 'incierto', codigo: 'TIMEOUT' };
  if (r.error === 'network') return { estado: 'incierto', codigo: 'NETWORK' };
  const s = r.status ?? 0;
  if (s === 200 || s === 202) return { estado: 'solicitud_aceptada', codigo: `HTTP_${s}` };
  if (s === 429) return { estado: 'pendiente', codigo: 'HTTP_429', no_recibido: true }; // rechazada antes de procesar
  if (s === 400 || s === 401 || s === 402 || s === 403 || s === 404 || s === 422) return { estado: 'error_definitivo', codigo: `HTTP_${s}` };
  return { estado: 'incierto', codigo: `HTTP_${s || 'DESCONOCIDO'}` };
}

export type PlantillaKommo = {
  id: number; type: string; name: string; content: string; waba_category: string | null; waba_language: string | null;
  _embedded?: { reviews?: { source_id: number; status: string }[] };
};
export type RequisitoPlantilla = { sourceId: number; idioma: string; categoria: 'MARKETING' | 'UTILITY'; variablesPermitidas: string[]; textoAprobado: string };

/** Variables de Kommo tipo {{contact.name}} / {{lead.cf.123}}. */
export function variablesDe(texto: string): string[] {
  return [...new Set([...texto.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1]))];
}
export function huellaPlantilla(p: PlantillaKommo): string {
  const s = `${p.id}|${p.waba_language}|${p.waba_category}|${p.content}`;
  let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `fnv1a-${(h >>> 0).toString(16)}-${s.length}`;
}

/** Bloquea toda plantilla que no sea WABA aprobada para el canal exacto y con el texto aprobado por el administrador. */
export function validarPlantilla(p: PlantillaKommo | null, req: RequisitoPlantilla): string | null {
  if (!p) return 'PLANTILLA_INEXISTENTE';
  if (p.type !== 'waba') return 'PLANTILLA_NO_WABA';
  const review = p._embedded?.reviews?.find((r) => r.source_id === req.sourceId);
  if (review?.status !== 'approved') return 'PLANTILLA_NO_APROBADA';
  if (p.waba_language !== req.idioma) return 'PLANTILLA_IDIOMA';
  if (p.waba_category !== req.categoria) return 'PLANTILLA_CATEGORIA';
  if (variablesDe(p.content).some((v) => !req.variablesPermitidas.includes(v))) return 'PLANTILLA_VARIABLES';
  if (p.content.trim() !== req.textoAprobado.trim()) return 'PLANTILLA_TEXTO_DISTINTO';
  return null;
}

export type Destinatario = { id: string; claim_token: string; kommo_contact_id: number };

/**
 * Lanza el Salesbot de campaña sobre el CONTACTO (entity_type 1): no crea Leads ni cambia etapas.
 * El orden obligatorio es: confirmar_antes_de_envio_v5 → esta llamada → registrar_resultado_v5.
 * `confirmado` debe ser exactamente el `true` devuelto por confirmar_antes_de_envio_v5 (que exige el
 * interruptor privado 'campanas_envio_habilitado'); sin él no se llama a Kommo.
 */
export async function lanzarSalesbotCampana(
  cfg: KommoConfig, botId: number, d: Destinatario, opts: { confirmado: boolean; timeoutMs?: number; fetchImpl?: typeof fetch },
): Promise<Clasificacion> {
  if (opts.confirmado !== true) return { estado: 'pendiente', codigo: 'SIN_CONFIRMACION', no_recibido: true };
  const base = cfg.baseUrl ?? `https://${cfg.subdomain}.kommo.com`;
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15_000);
  try {
    const res = await (opts.fetchImpl ?? fetch)(`${base}/api/v2/salesbot/run`, {
      method: 'POST', signal: ctrl.signal, redirect: 'error',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([{ bot_id: botId, entity_id: d.kommo_contact_id, entity_type: 1 }]),
    });
    await res.text().catch(() => '');
    return clasificarLanzamiento({ status: res.status });
  } catch (e) {
    return clasificarLanzamiento({ error: (e as Error)?.name === 'AbortError' ? 'timeout' : 'network' });
  } finally { clearTimeout(t); }
}
