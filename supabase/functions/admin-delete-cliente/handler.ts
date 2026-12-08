export const corsHeaders = { 'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type' };
type Result = { data: unknown; error: { code?: string } | null };
type Caller = { authenticate(): Promise<boolean>; manage(cliente: string, modo: 'hard'|'archive'): Promise<Result> };
const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers:{...corsHeaders,'Content-Type':'application/json'} });
export async function handleDeleteCliente(req: Request, createCaller: (header: string) => Caller): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null,{headers:corsHeaders});
  if (req.method !== 'POST') return json({error:'Método inválido'},405);
  const authorization=req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({error:'No autorizado'},401);
  try {
    const caller=createCaller(authorization);
    if (!await caller.authenticate()) return json({error:'Token inválido'},401);
    let body: unknown;
    try { body=await req.json(); } catch { return json({error:'JSON inválido'},400); }
    if (!body || typeof body!=='object' || Array.isArray(body)) return json({error:'Parámetros inválidos'},400);
    const {cliente_id,modo}=body as Record<string,unknown>;
    if (typeof cliente_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cliente_id) || (modo!=='hard' && modo!=='archive')) return json({error:'Parámetros inválidos'},400);
    const {data,error}=await caller.manage(cliente_id,modo);
    if (error) return json({error:error.code==='42501'?'Solo administradores pueden eliminar clientes.':'No se pudo completar la operación.'},error.code==='42501'?403:500);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return json({error:'Respuesta inválida'},500);
    const result=data as Record<string,unknown>;
    if (result.error) return json(result,result.code==='not_found'?404:409);
    if (result.success!==true) return json({error:'Respuesta inválida'},500);
    return json(result,200);
  } catch { return json({error:'No se pudo completar la operación.'},500); }
}
