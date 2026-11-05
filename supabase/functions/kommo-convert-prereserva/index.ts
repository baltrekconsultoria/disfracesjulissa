// Convierte una prereserva Kommo en una reserva real del aplicativo — F2.1.
// No genera PDF, no llama a Kommo, no mueve etapas: el outbound de Fase 1 se
// dispara después, en el flujo normal de firma.
//
// La RPC es transaccional: si falla, TODO se revierte (incluida cualquier marca de
// error escrita dentro de ella). Por eso el estado 'error' se persiste AQUÍ, en un
// UPDATE separado y posterior al fallo.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { authorize } from '../_shared/authorize.ts';
import { sanitizarError } from '../_shared/inbound.ts';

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
    const mensaje = sanitizarError(error.message);
    console.error(JSON.stringify({ evt: 'kommo_convert_error', prereserva: parsed.data.prereserva_id, detalle: mensaje }));
    // UPDATE separado: la transacción de la RPC ya se revirtió por completo.
    await auth.admin
      .from('kommo_prereservas')
      .update({ estado: 'error', ultimo_error: mensaje })
      .eq('id', parsed.data.prereserva_id)
      .neq('estado', 'convertida');
    return json(400, {
      success: false,
      message: 'No se pudo convertir la prereserva: ' + mensaje,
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
