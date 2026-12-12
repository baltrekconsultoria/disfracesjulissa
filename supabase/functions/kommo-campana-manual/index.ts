// Manual exclusive QA only. GET verifies resources without claims/writes; POST requires an existing window.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3.25.76';
import { getKommoConfig } from '../_shared/kommo.ts';
import { logBoot } from '../_shared/build-info.ts';
import { ejecutarSolicitudQA, verificarRecursosQA, lanzarIntentoQA, QA_CAMPANA, QA_CONTACTO } from './ventana.ts';
const Body=z.object({campana_id:z.literal(QA_CAMPANA),revision:z.literal(1),kommo_contact_id:z.literal(QA_CONTACTO),ventana_id:z.string().uuid(),confirmo_destinatario:z.literal(true)}).strict();
const json=(status:number,payload:unknown)=>new Response(JSON.stringify(payload),{status,headers:{...corsHeaders,'Content-Type':'application/json'}});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
 const build=logBoot('kommo-campana-manual');
 const requestId=crypto.randomUUID();
 if(!['GET','POST'].includes(req.method))return json(405,{ok:false,codigo:'METODO'});
 const url=Deno.env.get('SUPABASE_URL')!;
 const userClient=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:req.headers.get('Authorization')??''}}});
 const {data:u}=await userClient.auth.getUser();
 if(!u?.user)return json(401,{ok:false,codigo:'NO_AUTENTICADO'});
 const actor=u.user.id;
 const admin=async()=>{
  const [a,s]=await Promise.all([userClient.rpc('has_role',{_user_id:actor,_role:'admin'}),userClient.rpc('is_active_staff',{_user_id:actor})]);
  return !a.error&&!s.error&&a.data===true&&s.data===true;
 };
 if(!(await admin()))return json(403,{ok:false,codigo:'NO_ADMIN'});
 try{
  if(req.method==='GET'){
   if(new URL(req.url).search)return json(400,{ok:false,codigo:'DATOS_INVALIDOS'});
   const codigo=await verificarRecursosQA(getKommoConfig());
   return json(200,{ok:codigo===null,codigo:codigo??'RECURSOS_VERIFICADOS',salesbot:209475,plantilla:145739,fuente:31554,contacto:QA_CONTACTO,disparadores_verificables:false,configuracion_interna_verificable:false,build:build.commit});
  }
  let raw:unknown;try{raw=await req.json();}catch{return json(400,{ok:false,codigo:'JSON_INVALIDO'});}
  const p=Body.safeParse(raw);if(!p.success)return json(400,{ok:false,codigo:'DATOS_INVALIDOS'});
  const {campana_id,revision,kommo_contact_id,ventana_id}=p.data;
  const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const r=await ejecutarSolicitudQA(campana_id,revision,kommo_contact_id,ventana_id,{
   admin,
   iniciar:async()=>{const {data,error}=await db.rpc('iniciar_procesamiento_qa_v5',{p_ventana:ventana_id,p_actor:actor,p_request:requestId});if(error)throw error;return data;},
   verificarRecursos:()=>verificarRecursosQA(getKommoConfig()),
   consumir:async()=>{const {data,error}=await db.rpc('consumir_procesamiento_qa_v5',{p_proceso:requestId,p_actor:actor});if(error)throw error;return data;},
   verificarAntesLanzar:async(i)=>{const {data,error}=await db.rpc('verificar_antes_lanzamiento_qa_v5',{p_proceso:requestId,p_dest:i.id,p_token:i.claim_token});if(error)throw error;return data===true;},
   lanzar:i=>lanzarIntentoQA(getKommoConfig(),i),
   registrar:async(i,r)=>{const {data,error}=await db.rpc('registrar_resultado_v5',{p_dest:i.id,p_token:i.claim_token,p_estado:r.estado,p_detalle:{codigo:r.codigo,no_recibido:r.no_recibido===true,actor,ventana_id,build:build.commit}});if(error||data!==true)throw new Error('RESULTADO_NO_PERSISTIDO');},
   finalizar:async(estado,codigo,noRecibido)=>{const {data,error}=await db.rpc('finalizar_procesamiento_qa_v5',{p_proceso:requestId,p_actor:actor,p_estado:estado,p_codigo:codigo,p_no_recibido:noRecibido});if(error)throw error;return data;},
  });
  console.log(JSON.stringify({evt:'campana_qa_ventana',campana_id,ventana_id,codigo:r.codigo,fase:r.fase,request_id:requestId,build:build.commit}));
  const status='http_status' in r&&typeof r.http_status==='number'?r.http_status:'estado' in r?200:403;
  return json(status,{ok:'estado' in r&&r.estado==='solicitud_aceptada',...r,request_id:requestId,entrega_verificable:false,build:build.commit});
 }catch(e){console.error(JSON.stringify({evt:'campana_qa_error',fase:'entrada_o_lectura',request_id:requestId,codigo:(e as {code?:string})?.code??'ERROR',detalle:String((e as Error)?.message??e).slice(0,200)}));return json(503,{ok:false,codigo:'VERIFICACION_NO_DISPONIBLE',fase:'entrada_no_confirmada',bloqueado:true,request_id:requestId,build:build.commit});}
});
