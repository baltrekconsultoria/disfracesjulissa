// Convierte una prereserva Kommo en una reserva real del aplicativo.
// INERTE hasta despliegue. No genera PDF, no llama a Kommo, no mueve etapas.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.23.8';
import { authorize } from '../_shared/authorize.ts';

const BodySchema = z.object({ prereserva_id: z.string().uuid() });

function json(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });

  const auth = await authorize(req, 'alquileres', 'write');
  if (!auth.ok || !auth.admin || !auth.userId) {
    return json(auth.status, { success: false, message: auth.message ?? 'No autorizado.' });
  }

  let raw: unknown = {};
  try { raw = await req.json(); } catch { raw = {}; }
  const parsed = BodySchema.safeParse(raw ?? {});
  if (!parsed.success) {
    return json(400, { success: false, message: 'Debes indicar una prereserva válida.' });
  }

  const { data, error } = await auth.admin.rpc('convert_kommo_prereserva', {
    p_prereserva_id: parsed.data.prereserva_id,
    p_user_id: auth.userId,
  });

  if (error) {
    console.error('convert_kommo_prereserva error:', error.message);
    return json(400, {
      success: false,
      message: 'No se pudo convertir la prereserva: ' + (error.message ?? 'error desconocido'),
    });
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return json(400, { success: false, message: 'La conversión no devolvió resultados.' });
  }

  return json(200, {
    success: true,
    numero_contrato: row.numero_contrato,
    cliente_id: row.cliente_id,
    cantidad_disfraces: row.cantidad_disfraces,
    kommo_lead_id: row.kommo_lead_id,
  });
});
