import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const corsHeaders = { 'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type' };
const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers:{...corsHeaders,'Content-Type':'application/json'} });
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null,{headers:corsHeaders});
  if (req.method !== 'POST') return json({error:'Método inválido'},405);
  const authorization=req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({error:'No autorizado'},401);
  try {
    const caller=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:authorization}}});
    const {data: auth,error: authError}=await caller.auth.getUser();
    if (authError || !auth.user) return json({error:'Token inválido'},401);
    const body=await req.json();
    if (typeof body?.cliente_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.cliente_id) || !['hard','archive'].includes(body.modo)) return json({error:'Parámetros inválidos'},400);
    const {data,error}=await caller.rpc('admin_gestionar_cliente',{p_cliente:body.cliente_id,p_modo:body.modo});
    if (error) return json({error:error.code==='42501'?'Solo administradores pueden eliminar clientes.':'No se pudo completar la operación.'},error.code==='42501'?403:500);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return json({error:'Respuesta inválida'},500);
    if (data.error) return json(data,data.code==='not_found'?404:409);
    return json(data,200);
  } catch { return json({error:'No se pudo completar la operación.'},500); }
});
