// Exclusive manual QA: validate → remote GETs → active admin → atomic consumption → one POST.
import { clasificarLanzamiento, validarPlantilla, type Clasificacion } from '../_shared/campana-kommo.ts';
import { CAMPANA_SALESBOT_ID, CAMPANA_PLANTILLA_ID, REQUISITO_PLANTILLA_CAMPANA } from '../_shared/campana-config.ts';
import { kommoFetch, normalizePhone, type KommoConfig } from '../_shared/kommo.ts';
export const QA_CAMPANA = '3f2629f3-02ff-409a-9580-865785a4929c';
export const QA_CONTACTO = 76347399;
export const QA_TELEFONO = '+51964611716';
export type IntentoQA = { ok: true; id: string; claim_token: string; kommo_contact_id: number; expira_at: string; server_now: string; telefono: string; dispatch_deadline?: number };
export type EstadoVentana = { id?: string; habilitada: boolean; expira_at?: string; motivo?: string };
export type DepsVentana = {
 estado: () => Promise<EstadoVentana>; verificarRecursos: () => Promise<string | null>;
 admin: () => Promise<boolean>; consumir: () => Promise<IntentoQA | { ok: false; codigo: string }>;
 verificarAntesLanzar: (i: IntentoQA) => Promise<boolean>;
 lanzar: (i: IntentoQA) => Promise<Clasificacion>; registrar: (i: IntentoQA,r: Clasificacion) => Promise<void>;
 ahora?: () => number;
};
export type DepsSolicitudQA = Omit<DepsVentana, 'estado'> & {
 iniciar: () => Promise<{ok:boolean;codigo?:string;proceso_id?:string}>;
 finalizar: (estado:string,codigo:string,noRecibido:boolean) => Promise<{ok:boolean;fase?:string}>;
};
// The durable entry gate owns the window before ANY processing. A crash/lost RPC response keeps it blocked.
export async function ejecutarSolicitudQA(campana:string,revision:number,contacto:number,ventana:string,deps:DepsSolicitudQA) {
 if(campana!==QA_CAMPANA||revision!==1||contacto!==QA_CONTACTO)return {codigo:'VENTANA_FUERA_ALCANCE',fase:'rechazado',bloqueado:true};
 if(!(await deps.admin()))return {codigo:'NO_ADMIN',fase:'rechazado',bloqueado:true};
 const inicio=await deps.iniciar();
 if(!inicio.ok)return {codigo:inicio.codigo??'REVISION_ADMINISTRATIVA_REQUERIDA',fase:'rechazado',bloqueado:true};
 let consumoSolicitado=false;
 try {
  const r=await ejecutarVentanaQA(campana,revision,contacto,ventana,{
   ...deps,estado:async()=>({id:ventana,habilitada:true}),
   consumir:async()=>{consumoSolicitado=true;return deps.consumir();},
  });
  const estado='estado' in r?r.estado??'':'';
  const fin=await deps.finalizar(estado,r.codigo,'no_recibido' in r&&r.no_recibido===true);
  if(!fin.ok)throw Error('RESULTADO_NO_PERSISTIDO');
  return {...r,fase:fin.fase,bloqueado:true,proceso_id:inicio.proceso_id,...(r.codigo.startsWith('SQL_')?{http_status:503}:{})};
 } catch(e) {
  const sql=(e as {code?:string})?.code;
  const codigo=sql&&/^[0-9A-Z]{5}$/.test(sql)?`SQL_${sql}`:'PROCESAMIENTO_NO_DISPONIBLE';
  let fase=consumoSolicitado?'consumo_no_confirmado':'fallo_antes_consumo';
  try {const fin=await deps.finalizar('',codigo,false);if(fin.ok&&fin.fase)fase=fin.fase;}catch{/* durable gate remains locked, never resume */}
  return {codigo,fase,bloqueado:true,proceso_id:inicio.proceso_id,http_status:503};
 }
}
export function intentoVigente(i: IntentoQA, ahora = Date.now()): boolean {
 return i.ok === true && typeof i.id === 'string' && typeof i.claim_token === 'string' && i.kommo_contact_id === QA_CONTACTO && i.telefono === QA_TELEFONO && Number.isFinite(Date.parse(i.expira_at)) && Date.parse(i.expira_at) > ahora;
}
export async function ejecutarVentanaQA(campana: string, revision: number, contacto: number, ventana: string, deps: DepsVentana) {
 if (campana !== QA_CAMPANA || revision !== 1 || contacto !== QA_CONTACTO) return { codigo: 'VENTANA_FUERA_ALCANCE' };
 if (!(await deps.admin())) return { codigo: 'NO_ADMIN' };
 const e = await deps.estado();
 if (!e.habilitada || e.id !== ventana) return { codigo: e.motivo ?? 'VENTANA_CERRADA' };
 const recurso = await deps.verificarRecursos();
 if (recurso) return { codigo: recurso };
 if (!(await deps.admin())) return { codigo: 'NO_ADMIN' };
 // This RPC rechecks every local condition under locks, and consumes window+QA+recipient atomically.
 const started = performance.now();
 const i = await deps.consumir();
 if (!i.ok) return { codigo: i.codigo };
 // Conservative database-clock budget: subtract the entire RPC round trip, never assume clock synchronization.
 i.dispatch_deadline = started + Date.parse(i.expira_at) - Date.parse(i.server_now);
 let r: Clasificacion;
 if (!intentoVigente(i, (deps.ahora ?? Date.now)()) || !Number.isFinite(i.dispatch_deadline) || performance.now() >= i.dispatch_deadline) r = { estado: 'error_definitivo', codigo: 'VENTANA_VENCIDA_ANTES_POST', no_recibido: true };
 else {
  // This closes only the interval before the SQL check; a BAJA can still arrive after it.
  let permitido=false;
  try { permitido=await deps.verificarAntesLanzar(i); } catch { /* fail closed; no external request */ }
  if (!permitido) r = { estado:'error_definitivo', codigo:'VERIFICACION_ANTES_POST_FALLIDA', no_recibido:true };
  else if (!intentoVigente(i, (deps.ahora ?? Date.now)()) || performance.now() >= i.dispatch_deadline) r = { estado:'error_definitivo', codigo:'VENTANA_VENCIDA_ANTES_POST', no_recibido:true };
  else { try { r = await deps.lanzar(i); } catch { r = { estado:'incierto', codigo:'NETWORK' }; } }
 }
 // Persistence failure does not undo consumption or authorize another POST.
 try { await deps.registrar(i,r); } catch { return { estado: 'incierto', codigo: 'RESULTADO_NO_PERSISTIDO' }; }
 return r;
}

export function validarRecursos(bot: any, plantilla: any, contacto: any): string | null {
 if (Number(bot?.id) !== CAMPANA_SALESBOT_ID || bot?.settings?.active !== true) return 'BOT_NO_DISPONIBLE';
 if (Number(plantilla?.id) !== CAMPANA_PLANTILLA_ID) return 'PLANTILLA_INEXISTENTE';
 const error = validarPlantilla(plantilla,REQUISITO_PLANTILLA_CAMPANA);
 if (error) return error;
 if (Number(contacto?.id) !== QA_CONTACTO || !Array.isArray(contacto?.custom_fields_values)) return 'KOMMO_IDENTIDAD';
 const phones = contacto.custom_fields_values.filter((c: any) => c.field_code === 'PHONE').flatMap((c: any) => Array.isArray(c.values) ? c.values.map((v: any) => normalizePhone(v.value)) : [null]);
 if (!phones.length || phones.some((p: string | null) => p !== QA_TELEFONO)) return 'KOMMO_TELEFONO';
 return null;
}
export async function verificarRecursosQA(cfg: KommoConfig): Promise<string | null> {
 let bot: any = null;
 for (let page=1;page<=100;page++) {
  const { data } = await kommoFetch(cfg,`/api/v4/bots?limit=250&page=${page}`);
  if (!Array.isArray(data?._embedded?.items)) return 'BOT_RESPUESTA_INVALIDA';
  bot = data._embedded.items.find((b: any) => Number(b.id) === CAMPANA_SALESBOT_ID);
  if (bot || !data?._links?.next) break;
  if (page===100) return 'BOT_PAGINACION_INCOMPLETA';
 }
 const [p,c] = await Promise.all([
  kommoFetch(cfg,`/api/v4/chats/templates/${CAMPANA_PLANTILLA_ID}?with=reviews`),
  kommoFetch(cfg,`/api/v4/contacts/${QA_CONTACTO}`),
 ]);
 return validarRecursos(bot,p.data,c.data);
}
// No general code switch is enabled: only the already-consumed, exact, unexpired server permit is accepted.
export async function lanzarIntentoQA(cfg: KommoConfig,i: IntentoQA,fetchImpl: typeof fetch = fetch): Promise<Clasificacion> {
 if (!intentoVigente(i) || !Number.isFinite(i.dispatch_deadline) || performance.now() >= i.dispatch_deadline!) return { estado: 'error_definitivo',codigo: 'VENTANA_VENCIDA_ANTES_POST',no_recibido: true };
 const ctrl = new AbortController(); const timer=setTimeout(()=>ctrl.abort(),15_000);
 try {
  // Deadline is checked synchronously right next to fetch; expiry is independent of UI/cron.
  if (!intentoVigente(i) || performance.now() >= i.dispatch_deadline!) return { estado: 'error_definitivo',codigo: 'VENTANA_VENCIDA_ANTES_POST',no_recibido: true };
  const r=await fetchImpl(`${cfg.baseUrl ?? `https://${cfg.subdomain}.kommo.com`}/api/v2/salesbot/run`,{
   method:'POST',signal:ctrl.signal,headers:{Authorization:`Bearer ${cfg.token}`,'Content-Type':'application/json'},
   body:JSON.stringify([{bot_id:CAMPANA_SALESBOT_ID,entity_id:QA_CONTACTO,entity_type:1}]),redirect:'error',
  });
  await r.text().catch(()=> ''); return clasificarLanzamiento({status:r.status});
 } catch(e) { return clasificarLanzamiento({error:(e as Error)?.name==='AbortError'?'timeout':'network'}); }
 finally { clearTimeout(timer); }
}
