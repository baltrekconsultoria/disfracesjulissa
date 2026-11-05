import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { logBoot, isDiagnostic, diagnosticResponse } from '../_shared/build-info.ts';

const BUILD = logBoot('kommo-send-contrato');
import { z } from 'npm:zod@3.25.76';
import { authorize, isAdminRequest } from '../_shared/authorize.ts';
import { envíosPendientes, procesarLote } from '../_shared/envio-cola.ts';
import { verificarElegibilidadEnvio } from '../_shared/elegibilidad-envio.ts';

const BodySchema = z.object({
  envio_id: z.string().uuid().optional(),
  /** Modo reintento: procesa hasta N envíos pendientes/erróneos. */
  retry_pending: z.boolean().optional(),
  max: z.number().int().min(1).max(20).optional(),
  /** Reintento manual seguro de UNA fila: no reactiva retry, no resetea intentos, falla congelado. */
  modo: z.enum(['manual_controlado']).optional(),
});

function json(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (isDiagnostic(req)) return await diagnosticResponse(req, BUILD, corsHeaders, isAdminRequest);
  if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });

  const auth = await authorize(req, 'alquileres', 'write');
  if (!auth.ok || !auth.admin) return json(auth.status, { success: false, message: auth.message });
  const admin = auth.admin;

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { success: false, message: 'Body inválido.' }); }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return json(400, { success: false, message: parsed.error.issues[0]?.message ?? 'Datos inválidos.' });
  }
  const { envio_id, retry_pending, max, modo } = parsed.data;

  if (modo === 'manual_controlado') {
    if (!envio_id || retry_pending) return json(400, { success: false, message: 'El modo manual controlado exige exactamente un envio_id.' });
    const resultados = await procesarLote(admin, [envio_id], { modo, userId: auth.userId ?? null });
    return json(200, { success: resultados.every((r) => r.ok), modo, build: BUILD, procesados: resultados.length, resultados });
  }

  const candidatos: string[] = [];
  if (envio_id) {
    const { data, error } = await admin.from('kommo_envios').select('id, estado').eq('id', envio_id).maybeSingle();
    if (error) return json(200, { success: false, message: error.message });
    if (!data) return json(404, { success: false, message: 'Envío no encontrado.' });
    if (data.estado === 'enviado_kommo') {
      return json(200, { success: true, skipped: true, message: 'El contrato ya fue enviado a Kommo.' });
    }
    if (data.estado === 'procesando') {
      return json(200, { success: true, skipped: true, message: 'El envío ya se está procesando.' });
    }
    // Botón «Reintentar»: primero se valida (sin escribir nada) y luego se procesa como intento
    // manual controlado, que NO reinicia intentos ni reactiva el reintento automático.
    const eleg = (await verificarElegibilidadEnvio(admin, data.id)) as { ok: boolean; code?: string; motivo?: string };
    if (!eleg.ok) {
      return json(200, { success: false, build: BUILD, procesados: 0, resultados: [{ envio_id: data.id, ok: false, skipped: true, code: eleg.code, message: eleg.motivo }] });
    }
    const resultados = await procesarLote(admin, [data.id], { modo: 'manual_controlado', userId: auth.userId ?? null });
    return json(200, { success: resultados.every((r) => r.ok), modo: 'manual_controlado', build: BUILD, procesados: resultados.length, resultados });
    candidatos.push(data.id);
  } else if (retry_pending) {
    candidatos.push(...(await envíosPendientes(admin, max ?? 5)));
  } else {
    return json(400, { success: false, message: 'Indique envio_id o retry_pending.' });
  }

  const resultados = await procesarLote(admin, candidatos);
  const ok = resultados.every((r) => r.ok);
  return json(200, { success: ok, build: BUILD, procesados: resultados.length, resultados });
});
