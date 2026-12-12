// Runs only inside run.sh's disposable PostgreSQL cluster. All critical SQL calls are real.
import { ejecutarSolicitudQA, lanzarIntentoQA, QA_CAMPANA, type DepsSolicitudQA } from '../../supabase/functions/kommo-campana-manual/ventana.ts';
const actor='00000000-0000-0000-0000-000000000001';
if(Deno.env.get('PGPORT')!=='55439'||!Deno.env.get('PGHOST')?.startsWith('/tmp/qa503-pg-'))throw Error('Disposable cluster required');
const lit=(x:unknown)=>`'${String(x).replaceAll("'","''")}'`;
async function query(sql:string,admin=false){
 const prefix=admin?`SET request.jwt.claim.sub=${lit(actor)};`:`SET request.jwt.claim.sub=''; SET ROLE service_role;`;
 const r=await new Deno.Command('psql',{args:['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-c',prefix+sql],stdout:'piped',stderr:'piped'}).output();
 if(!r.success)throw Error(new TextDecoder().decode(r.stderr));
 const text=new TextDecoder().decode(r.stdout).trim();return text?JSON.parse(text):null;
}
function check(ok:boolean,label:string){if(!ok)throw Error('FAIL '+label);console.log('PASS integration '+label);}
async function reset(){return await query('SELECT to_json(t_reset())',true) as string;}
let posts=0;
function deps(window:string,process:string,external:'accepted'|'uncertain'='accepted'):DepsSolicitudQA{return {
 admin:()=>query(`SELECT to_json(has_role(${lit(actor)},'admin') AND is_active_staff(${lit(actor)}))`,true),
 iniciar:()=>query(`SELECT iniciar_procesamiento_qa_v5(${lit(window)},${lit(actor)},${lit(process)})`),
 consumir:()=>query(`SELECT consumir_procesamiento_qa_v5(${lit(process)},${lit(actor)})`),
 // Only Kommo resources/transport are simulated. No SQL or classification substitutes.
 verificarRecursos:async()=>null,
 lanzar:i=>lanzarIntentoQA({subdomain:'isolated-only',token:'NOT_A_CREDENTIAL'},i,async()=>{posts++;if(external==='uncertain')throw Error('simulated transport failure');return new Response('',{status:202});}),
 registrar:async(i,r)=>{const ok=await query(`SELECT to_json(registrar_resultado_v5(${lit(i.id)},${lit(i.claim_token)},${lit(r.estado)},${lit(JSON.stringify({codigo:r.codigo,no_recibido:r.no_recibido===true}))}::jsonb))`);if(!ok)throw Error('result persistence failed');},
 finalizar:(estado,codigo,no)=>query(`SELECT finalizar_procesamiento_qa_v5(${lit(process)},${lit(actor)},${lit(estado)},${lit(codigo)},${no})`),
};}
let window=await reset();let process=crypto.randomUUID();
const before=deps(window,process);before.verificarRecursos=async()=>{throw Error('simulated Kommo GET outage');};
let r=await ejecutarSolicitudQA(QA_CAMPANA,1,76347399,window,before);
check('http_status' in r&&r.http_status===503&&r.fase==='fallo_antes_consumo','HTTP 503 confirmed before consumption');
check(posts===0,'zero launch calls before consumption');
const reloaded=await query(`SELECT consultar_ventana_qa_v5(${lit(QA_CAMPANA)},1)`,true);
check(reloaded.bloqueo_procesamiento===true&&!reloaded.habilitada&&!reloaded.puede_abrir,'503 block survives fresh SQL session/reload');
r=await ejecutarSolicitudQA(QA_CAMPANA,1,76347399,window,deps(window,crypto.randomUUID()));
check(r.codigo==='REVISION_ADMINISTRATIVA_REQUERIDA'&&posts===0,'503 second direct request blocked');
check(await query('SELECT to_json(intentos=0 AND solicitado_at IS NULL) FROM campana_destinatarios')===true,'503 leaves attempt unconsumed');
window=await reset();process=crypto.randomUUID();
r=await ejecutarSolicitudQA(QA_CAMPANA,1,76347399,window,deps(window,process));
check(r.fase==='aceptado'&&posts===1,'real SQL consumption precedes one accepted external request');
check(await query('SELECT to_json(intentos=1 AND estado=\'solicitud_aceptada\') FROM campana_destinatarios')===true,'accepted result persisted with one attempt');
check(await query(`SELECT to_json(total=1) FROM public.indicadores_campana_v5(${lit(QA_CAMPANA)}) WHERE estado='solicitud_aceptada'`,true)===true,'accepted result remains visible in indicators after reload');
check(await query("SELECT to_json(estado='consumida' AND resultado='solicitud_aceptada') FROM campana_qa_autorizaciones")===true,'accepted status persists on consumed QA');

window=await reset();process=crypto.randomUUID();
r=await ejecutarSolicitudQA(QA_CAMPANA,1,76347399,window,deps(window,process,'uncertain'));
check(r.fase==='incierto'&&posts===2,'external uncertainty after real consumption');
r=await ejecutarSolicitudQA(QA_CAMPANA,1,76347399,window,deps(window,crypto.randomUUID()));
check(r.codigo==='REVISION_ADMINISTRATIVA_REQUERIDA'&&posts===2,'uncertain result never dispatches again');
check(await query("SELECT to_json(estado='consumida') FROM campana_qa_autorizaciones")===true,'uncertainty never resets QA');
window=await reset();process=crypto.randomUUID();
const persistence=deps(window,process);persistence.registrar=async(i,r)=>{await query(`SELECT to_json(registrar_resultado_v5(${lit(i.id)},${lit(i.claim_token)},${lit(r.estado)},'{"codigo":"HTTP_202"}'))`);throw Error('simulated lost persistence response');};
r=await ejecutarSolicitudQA(QA_CAMPANA,1,76347399,window,persistence);
check(r.fase==='incierto'&&r.codigo==='RESULTADO_NO_PERSISTIDO'&&posts===3,'lost persistence response keeps uncertainty and blocks retry');
console.log('QA503 function integration with REAL SQL OK');
