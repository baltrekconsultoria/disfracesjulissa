import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';

const BodySchema = z.object({
  value: z.string().trim().min(1, 'El valor no puede estar vacío').max(2000, 'El valor excede 2000 caracteres'),
});

function json(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function friendlyMessage(status: number): string {
  if (status >= 200 && status < 300) return 'Campo actualizado correctamente en Kommo.';
  switch (status) {
    case 400: return 'Datos inválidos enviados a Kommo.';
    case 401: return 'Token de Kommo inválido o expirado.';
    case 403: return 'Sin permisos para actualizar este lead.';
    case 404: return 'Lead o campo no encontrado en Kommo.';
    case 429: return 'Kommo está limitando las solicitudes. Intenta nuevamente en unos segundos.';
    default:
      if (status >= 500) return 'Kommo respondió con un error interno.';
      return `Kommo respondió con un estado inesperado (${status}).`;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json(405, { success: false, message: 'Método no permitido.' });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return json(400, { success: false, message: 'Body inválido: se esperaba JSON.' });
  }

  const parsed = BodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return json(400, {
      success: false,
      message: parsed.error.issues[0]?.message ?? 'Datos inválidos.',
    });
  }
  const { value } = parsed.data;

  const subdomain = Deno.env.get('KOMMO_SUBDOMAIN');
  const accessToken = Deno.env.get('KOMMO_ACCESS_TOKEN');
  const leadId = Deno.env.get('KOMMO_TEST_LEAD_ID');
  const fieldId = Deno.env.get('KOMMO_TEST_FIELD_ID');

  if (!subdomain || !accessToken || !leadId || !fieldId) {
    console.error('kommo-update-test: faltan secrets de configuración');
    return json(500, { success: false, message: 'Configuración incompleta del servidor.' });
  }

  const url = `https://${subdomain}.kommo.com/api/v4/leads/${leadId}`;
  const body = {
    custom_fields_values: [
      {
        field_id: Number(fieldId),
        values: [{ value }],
      },
    ],
  };

  let kommoResp: Response;
  try {
    kommoResp = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error('kommo-update-test: fallo de red', err);
    return json(502, { success: false, message: 'No se pudo contactar a Kommo.' });
  }

  const status = kommoResp.status;
  const text = await kommoResp.text();
  let parsedResp: any = null;
  try { parsedResp = text ? JSON.parse(text) : null; } catch { parsedResp = { raw: text }; }

  console.log('kommo-update-test result', { status, response: parsedResp });

  const summary = parsedResp && typeof parsedResp === 'object'
    ? { id: parsedResp.id, updated_at: parsedResp.updated_at }
    : null;

  const success = status >= 200 && status < 300;

  return json(success ? 200 : status >= 400 && status < 600 ? status : 502, {
    success,
    message: friendlyMessage(status),
    kommoStatus: status,
    kommoResponse: summary,
  });
});
