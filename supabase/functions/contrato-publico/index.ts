import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleContratoPublico } from '../_shared/contrato-publico.ts';

const admin = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false } },
);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  return await handleContratoPublico(
    req,
    {
      buscarEnvio: async (id) => {
        const { data, error } = await admin
          .from('kommo_envios')
          .select('pdf_path')
          .eq('id', id)
          .maybeSingle();
        if (error) throw new Error('lookup');
        return data ? { pdf_path: (data as any).pdf_path ?? null } : null;
      },
      descargarPdf: async (path) => {
        const { data, error } = await admin.storage.from('contratos').download(path);
        if (error || !data) return null;
        return new Uint8Array(await data.arrayBuffer());
      },
    },
    corsHeaders as unknown as Record<string, string>,
  );
});
