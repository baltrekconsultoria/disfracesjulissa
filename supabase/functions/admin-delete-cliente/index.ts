import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleDeleteCliente } from './handler.ts';
Deno.serve(req => handleDeleteCliente(req, authorization => {
  const caller=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:authorization}}});
  return {
    async authenticate() { const {data,error}=await caller.auth.getUser(); return !error && !!data.user; },
    async manage(cliente,modo) { return await caller.rpc('admin_gestionar_cliente',{p_cliente:cliente,p_modo:modo}); },
  };
}));
