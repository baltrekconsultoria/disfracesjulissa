import { z } from 'npm:zod@3.23.8';
import { esRespuestaCumpleanos, parseFechaCumpleanos } from './cumpleanos.ts';

/** `data` is not a signed assertion of the customer's answer. */
export const WidgetData = z.object({
  message_id: z.string().trim().min(8).max(200),
  lead_id: z.number().int().positive(),
  contact_id: z.number().int().positive(),
  tipo_respuesta: z.enum(['fecha', 'rechazo', 'baja_marketing']),
  respuesta: z.string().trim().max(32).optional(),
  consentimiento_version: z.string().trim().min(1).max(80),
}).strict();
export const WidgetBody = z.object({ token: z.string().min(20), data: WidgetData, return_url: z.string().min(1).max(2048) }).strict();

export async function tokenFingerprint(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
}

export function normalizeWidgetData(value: z.infer<typeof WidgetData>) {
  if (!esRespuestaCumpleanos(value.tipo_respuesta)) return null;
  const fecha = value.tipo_respuesta === 'fecha' ? parseFechaCumpleanos(value.respuesta ?? '') : null;
  return { ...value, fecha_normalizada: fecha?.texto ?? null, fecha_valida: value.tipo_respuesta !== 'fecha' || !!fecha };
}
