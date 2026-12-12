import { assertEquals } from 'jsr:@std/assert@1';
import { ejecutarVentanaQA, ejecutarSolicitudQA, validarRecursos, verificarRecursosQA, lanzarIntentoQA, intentoVigente, QA_CAMPANA, type DepsVentana, type DepsSolicitudQA, type IntentoQA } from './ventana.ts';
import { CAMPANA_TEXTO_APROBADO } from '../_shared/campana-config.ts';
const id='11111111-1111-1111-1111-111111111111';
function intento():IntentoQA{return {ok:true,id,claim_token:id,kommo_contact_id:76347399,telefono:'+51964611716',expira_at:new Date(Date.now()+1800000).toISOString(),server_now:new Date().toISOString(),dispatch_deadline:performance.now()+1800000};}
function deps(log:string[],over:Partial<DepsVentana>={}):DepsVentana{return {estado:async()=>({id,habilitada:true}),admin:async()=>true,verificarRecursos:async()=>null,consumir:async()=>{log.push('consumir');return intento();},verificarAntesLanzar:async()=>true,lanzar:async()=>{log.push('POST');return {estado:'solicitud_aceptada',codigo:'HTTP_202'};},registrar:async()=>{log.push('registrar');},...over};}
const run=(d:DepsVentana,c=QA_CAMPANA,v=1,contacto=76347399)=>ejecutarVentanaQA(c,v,contacto,id,d);
function solicitud(log:string[],over:Partial<DepsSolicitudQA>={}):DepsSolicitudQA{return {...deps(log),iniciar:async()=>{log.push('gate');return {ok:true,proceso_id:id};},finalizar:async(estado)=>{log.push('finalizar');return {ok:true,fase:estado==='solicitud_aceptada'?'aceptado':estado==='incierto'?'incierto':'fallo_antes_consumo'};},...over};}
const runSolicitud=(d:DepsSolicitudQA)=>ejecutarSolicitudQA(QA_CAMPANA,1,76347399,id,d);
Deno.test('durable gate precedes consumption and sole POST',async()=>{const l:string[]=[];const r=await runSolicitud(solicitud(l));assertEquals(r.fase,'aceptado');assertEquals(l,['gate','consumir','POST','registrar','finalizar']);});
Deno.test('SQL 42501 confirmed pre-consumption produces 503 and zero POST',async()=>{const l:string[]=[];const r=await runSolicitud(solicitud(l,{consumir:async()=>({ok:false,codigo:'SQL_42501'})}));assertEquals(r.fase,'fallo_antes_consumo');assertEquals('http_status' in r?r.http_status:0,503);assertEquals(l,['gate','finalizar']);});
Deno.test('gate rejects a second request before external GET or consume',async()=>{const l:string[]=[];let gets=0;const r=await runSolicitud(solicitud(l,{iniciar:async()=>({ok:false,codigo:'REVISION_ADMINISTRATIVA_REQUERIDA'}),verificarRecursos:async()=>{gets++;return null;}}));assertEquals(r.codigo,'REVISION_ADMINISTRATIVA_REQUERIDA');assertEquals(gets,0);assertEquals(l,[]);});
Deno.test('lost consume RPC cannot be labeled confirmed no consumption',async()=>{const l:string[]=[];const r=await runSolicitud(solicitud(l,{consumir:async()=>{throw Error('network');},finalizar:async()=>{throw Error('offline');}}));assertEquals(r.fase,'consumo_no_confirmado');assertEquals(l,['gate']);});
Deno.test('external uncertain result stays blocked',async()=>{const l:string[]=[];const r=await runSolicitud(solicitud(l,{lanzar:async()=>{l.push('POST');return {estado:'incierto',codigo:'TIMEOUT'};}}));assertEquals(r.fase,'incierto');assertEquals(r.bloqueado,true);assertEquals(l.filter(x=>x==='POST').length,1);});
Deno.test('persistence failure after consumption remains uncertain',async()=>{const l:string[]=[];const r=await runSolicitud(solicitud(l,{registrar:async()=>{throw Error('db');}}));assertEquals(r.fase,'incierto');assertEquals(r.codigo,'RESULTADO_NO_PERSISTIDO');assertEquals(l.filter(x=>x==='POST').length,1);});
Deno.test('window: exclusive successful order',async()=>{const l:string[]=[];assertEquals((await run(deps(l))).estado,'solicitud_aceptada');assertEquals(l,['consumir','POST','registrar']);});
for(const [name,over] of [
 ['missing', {estado:async()=>({habilitada:false,motivo:'VENTANA_INEXISTENTE'})}],
 ['expired',{estado:async()=>({id,habilitada:false,motivo:'VENTANA_VENCIDA'})}],
 ['revoked',{estado:async()=>({id,habilitada:false,motivo:'VENTANA_REVOCADA'})}],
 ['non-admin',{admin:async()=>false}],
 ['wrong window',{estado:async()=>({id:'other',habilitada:true})}],
 ['changed remote phone',{verificarRecursos:async()=>'KOMMO_TELEFONO'}],
 ['revoked QA at final check',{consumir:async()=>({ok:false,codigo:'QA_NO_VIGENTE'})}],
 ] as [string,Partial<DepsVentana>][]){Deno.test('window blocks '+name+' without POST',async()=>{const l:string[]=[];await run(deps(l,over));assertEquals(l,[]);});}
Deno.test('window blocks wrong campaign, version and direct contact',async()=>{const l:string[]=[];await run(deps(l),'other');await run(deps(l),QA_CAMPANA,2);await run(deps(l),QA_CAMPANA,1,9);assertEquals(l,[]);});
Deno.test('window rechecks admin after remote GET',async()=>{let calls=0;const l:string[]=[];await run(deps(l,{admin:async()=>++calls===1}));assertEquals(calls,2);assertEquals(l,[]);});
Deno.test('window expires between preparation and POST',async()=>{const l:string[]=[];const r=await run(deps(l,{consumir:async()=>intento(),ahora:()=>Date.now()+3600000}));assertEquals(r.codigo,'VENTANA_VENCIDA_ANTES_POST');assertEquals(l,['registrar']);});
Deno.test('window: concurrent requests consume one and uncertain result is never retried',async()=>{const l:string[]=[];let consumed=false;const d=deps(l,{consumir:async()=>{if(consumed)return {ok:false,codigo:'VENTANA_CERRADA'};consumed=true;return intento();},lanzar:async()=>{l.push('POST');return {estado:'incierto',codigo:'TIMEOUT'};}});await Promise.all([run(d),run(d)]);await run(d);assertEquals(l.filter(x=>x==='POST').length,1);});
Deno.test('window: persistence failure does not launch again',async()=>{const l:string[]=[];assertEquals((await run(deps(l,{registrar:async()=>{throw Error('db');}}))).codigo,'RESULTADO_NO_PERSISTIDO');assertEquals(l,['consumir','POST']);});
const bot={id:209475,settings:{active:true}};
const template={id:145739,type:'waba',name:'dj_fidelizacion_clientes_v1',content:CAMPANA_TEXTO_APROBADO,waba_category:'MARKETING',waba_language:'es',_embedded:{reviews:[{source_id:31554,status:'approved'}]}};
const contact={id:76347399,custom_fields_values:[{field_code:'PHONE',values:[{value:'+51964611716'}]}]};
Deno.test('window: remote approved resource identities validated',()=>assertEquals(validarRecursos(bot,template,contact),null));
Deno.test('window: changed bot, template, source and secondary phone blocked',()=>{assertEquals(validarRecursos({...bot,id:209417},template,contact),'BOT_NO_DISPONIBLE');assertEquals(validarRecursos(bot,{...template,id:1},contact),'PLANTILLA_INEXISTENTE');assertEquals(validarRecursos(bot,{...template,_embedded:{reviews:[{source_id:1,status:'approved'}]}},contact),'PLANTILLA_NO_APROBADA');assertEquals(validarRecursos(bot,template,{...contact,custom_fields_values:[{field_code:'PHONE',values:[{value:'+51964611716'},{value:'+51999999999'}]}]}),'KOMMO_TELEFONO');});
Deno.test('window adapter: only exact consumed contact creates one simulated POST',async()=>{let n=0;const cfg={subdomain:'test',token:'synthetic-only'};const r=await lanzarIntentoQA(cfg,intento(),async(_url,init)=>{n++;assertEquals(init?.method,'POST');assertEquals(JSON.parse(init!.body as string),[{bot_id:209475,entity_id:76347399,entity_type:1}]);return new Response('',{status:202});});assertEquals(n,1);assertEquals(r.estado,'solicitud_aceptada');});
Deno.test('window adapter: expired or different identity produces zero HTTP calls',async()=>{let n=0;const cfg={subdomain:'test',token:'synthetic-only'};const fake=async()=>{n++;return new Response('',{status:202});};await lanzarIntentoQA(cfg,{...intento(),telefono:'+51999999999'},fake);await lanzarIntentoQA(cfg,{...intento(),expira_at:'2020-01-01T00:00:00Z'},fake);assertEquals(n,0);assertEquals(intentoVigente({...intento(),kommo_contact_id:9}),false);});
Deno.test('window: missing database clock cannot dispatch',async()=>{const l:string[]=[];const r=await run(deps(l,{consumir:async()=>({...intento(),server_now:''})}));assertEquals(r.codigo,'VENTANA_VENCIDA_ANTES_POST');assertEquals(l,['registrar']);});
Deno.test('window: database deadline consumed during RPC cannot dispatch despite local clock',async()=>{const l:string[]=[];const r=await run(deps(l,{consumir:async()=>({...intento(),server_now:new Date(Date.now()+3600000).toISOString()})}));assertEquals(r.codigo,'VENTANA_VENCIDA_ANTES_POST');assertEquals(l,['registrar']);});
Deno.test('window resources: real HAL items shape and complete pagination use GET only',async()=>{
 const original=globalThis.fetch;const paths:string[]=[];
 try{
  globalThis.fetch=async(input,init)=>{
   const url=new URL(String(input));paths.push(url.pathname+url.search);assertEquals(init?.method??'GET','GET');
   let data:unknown;
   if(url.pathname==='/api/v4/bots')data=url.searchParams.get('page')==='1'?{_embedded:{items:[{id:1}]},_links:{next:{href:'ignored'}}}:{_embedded:{items:[bot]},_links:{}};
   else if(url.pathname==='/api/v4/chats/templates/145739')data=template;
   else if(url.pathname==='/api/v4/contacts/76347399')data=contact;
   else throw Error('unexpected request');
   return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/hal+json'}});
  };
  assertEquals(await verificarRecursosQA({subdomain:'synthetic-only',token:'synthetic-only'}),null);
  assertEquals(paths.length,4);assertEquals(paths[1],'/api/v4/bots?limit=250&page=2');
 }finally{globalThis.fetch=original;}
});

Deno.test('BAJA after consumption blocks POST and persists a definitive non-send',async()=>{
 const l:string[]=[];let resultado:any;
 const r=await run(deps(l,{verificarAntesLanzar:async()=>false,registrar:async(_i,v)=>{resultado=v;l.push('registrar');}}));
 assertEquals(r.codigo,'VERIFICACION_ANTES_POST_FALLIDA');assertEquals(resultado.no_recibido,true);assertEquals(l,['consumir','registrar']);
});
Deno.test('last SQL validation failure closes without POST',async()=>{
 const l:string[]=[];const r=await run(deps(l,{verificarAntesLanzar:async()=>{throw Error('SQL');}}));
 assertEquals(r.codigo,'VERIFICACION_ANTES_POST_FALLIDA');assertEquals(l,['consumir','registrar']);
});
