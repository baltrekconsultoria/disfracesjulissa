import { supabase } from '@/integrations/supabase/client';
export const CAMPANA_VENTANA_QA = '3f2629f3-02ff-409a-9580-865785a4929c';
export type VentanaQa = { id?: string; estado_actual: string; habilitada: boolean; puede_abrir: boolean; motivo?: string; expira_at?: string; responsable?: string; telefono?: string; kommo_contact_id?: number; bloqueo_procesamiento?:boolean; proceso_id?:string; proceso_estado?:string; proceso_codigo?:string; puede_revisar?:boolean };
export type RespuestaVentana = {estado?:string;codigo?:string;fase?:string;bloqueado?:boolean};
export function mensajeProcesamiento(r:RespuestaVentana){
 if(r.fase==='fallo_antes_consumo')return 'Fallo confirmado antes del consumo. No se solicitó el lanzamiento a Kommo. El envío queda bloqueado hasta revisión administrativa.';
 if(r.fase==='fallo_despues_consumo')return 'El intento fue consumido y la solicitud fue rechazada sin aceptación. No se puede repetir; requiere revisión administrativa.';
 if(r.fase==='aceptado')return 'Solicitud aceptada por Kommo. No acredita entrega y no se puede repetir.';
 if(r.fase==='entrada_no_confirmada')return 'No se pudo confirmar el inicio. No se verificó el bloqueo persistente; no vuelva a solicitar el envío hasta revisar el estado del servidor.';
 if(['incierto','consumo_no_confirmado'].includes(r.fase??''))return 'El resultado no pudo confirmarse. No vuelva a solicitar el envío. El procesamiento queda bloqueado para revisión administrativa.';
 return motivoVentana(r.codigo);
}
export const MOTIVOS_VENTANA: Record<string,string> = {
 REVISION_ADMINISTRATIVA_REQUERIDA:'Existe un procesamiento pendiente de revisión administrativa. No se permite otra solicitud ni abrir una nueva ventana.',PROCESAMIENTO_REQUERIDO:'La solicitud no tiene el registro exclusivo del servidor. No se permite el envío.',REVISION_NO_SEGURA:'No se puede liberar este bloqueo: hay un consumo, resultado incierto o procesamiento sin concluir.',
 VENTANA_INEXISTENTE:'La ventana aún no está abierta.',VENTANA_CERRADA:'La ventana está cerrada, vencida o ya fue consumida.',VENTANA_VENCIDA:'La ventana venció.',VENTANA_REVOCADA:'La ventana fue cerrada por un administrador.',VENTANA_CONSUMIDA:'El único intento ya fue autorizado. No se puede repetir.',
 VENTANA_FUERA_ALCANCE:'Esta campaña, versión o destinatario no está autorizado.',VENTANA_OTRO_RESPONSABLE:'Solo el administrador que abrió la ventana puede solicitar el envío.',VENTANA_YA_ABIERTA:'Ya existe una ventana activa.',
 NO_ADMIN:'Se requiere un administrador activo.',GENERAL_DEBE_ESTAR_APAGADO:'El permiso comercial general debe permanecer apagado.',CAMPANA_NO_APROBADA:'La campaña no está aprobada en la versión autorizada.',APROBACION_INVALIDA:'La aprobación cambió o no es válida.',AUDIENCIA_NO_EXCLUSIVA:'La audiencia debe contener un único destinatario.',IDENTIDAD_DISTINTA:'El contacto o teléfono no coincide con el autorizado.',YA_PROCESADO:'El destinatario ya tiene un intento. No se reintenta.',QA_NO_VIGENTE:'La autorización QA venció, fue revocada o consumida.',QA_EXCLUSIVA_REQUERIDA:'Se requiere la autorización QA separada, no consentimiento comercial.',CONSENTIMIENTO_NO_ES_QA:'La ficha tiene consentimiento comercial; detener y revisar el alcance QA.',VERIFICACION_NO_DISPONIBLE:'No se pudo completar la verificación. No autoriza repetir un intento ya consumido.',
 BOT_NO_DISPONIBLE:'El Salesbot autorizado no está disponible.',BOT_RESPUESTA_INVALIDA:'Kommo no permitió verificar el Salesbot.',BOT_PAGINACION_INCOMPLETA:'No se pudo completar la consulta de Salesbots.',KOMMO_IDENTIDAD:'El contacto de Kommo no coincide.',KOMMO_TELEFONO:'El teléfono de Kommo no coincide de forma inequívoca.',PLANTILLA_NO_APROBADA:'La plantilla no está aprobada para el canal autorizado.',PLANTILLA_TEXTO_DISTINTO:'El texto de la plantilla cambió.',
};
export const motivoVentana=(codigo?:string)=>codigo?(MOTIVOS_VENTANA[codigo]??`Verificación bloqueada (${codigo}). Deténgase y revise la causa.`):'';
export function horaPeru(fecha?:string){return fecha?new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'medium',hour12:false}).format(new Date(fecha))+' (Perú, UTC-5)':'Sin ventana abierta';}
export function motivoBloqueoVentana(v:VentanaQa|undefined,activa:boolean){
 if(v?.proceso_estado==='aceptado'&&v.motivo==='REVISION_ADMINISTRATIVA_REQUERIDA')return 'Intento consumido y bloqueado: Kommo aceptó la solicitud. No se permite otro envío.';
 return v?.estado_actual==='abierta'&&!activa?'La ventana venció o dejó de estar habilitada.':motivoVentana(v?.motivo);
}
export function indicadorAceptacionInconsistente(v:VentanaQa|undefined,aceptadas:number|null){
 return v?.proceso_estado==='aceptado'&&aceptadas===0;
}
export function ventanaVigente(v:VentanaQa|undefined,ahora=Date.now()){return !!v?.habilitada&&!v.bloqueo_procesamiento&&v.estado_actual==='abierta'&&!!v.id&&Number.isFinite(Date.parse(v.expira_at??''))&&Date.parse(v.expira_at!)>ahora;}
async function rpc(nombre:string,args:Record<string,unknown>){const {data,error}=await supabase.rpc(nombre as never,args as never);if(error)throw new Error(motivoVentana(error.message));return data;}
export const consultarVentana=(id:string,revision:number)=>rpc('consultar_ventana_qa_v5',{p_campana:id,p_revision:revision}) as Promise<VentanaQa>;
export const abrirVentana=(id:string,revision:number)=>rpc('abrir_ventana_qa_v5',{p_campana:id,p_revision:revision,p_minutos:30,p_confirmo_configuracion:true});
export const cerrarVentana=(id:string)=>rpc('cerrar_ventana_qa_v5',{p_ventana:id});
export const revisarFallo=(id:string,motivo:string)=>rpc('revisar_fallo_qa_v5',{p_proceso:id,p_motivo:motivo});
export async function recursosVentana(){const {data,error}=await supabase.functions.invoke('kommo-campana-manual',{method:'GET'});if(error)throw new Error('No se pudieron verificar los recursos actuales de Kommo.');return data as {ok:boolean;codigo:string};}
export async function enviarVentana(id:string,revision:number,ventana:string){const {data,error}=await supabase.functions.invoke('kommo-campana-manual',{body:{campana_id:id,revision,kommo_contact_id:76347399,ventana_id:ventana,confirmo_destinatario:true}});
 if(error&&!data){const context=(error as {context?:Response}).context;if(context){try{return await context.json() as RespuestaVentana;}catch{/* network uncertainty */}}return {estado:'incierto',codigo:'NETWORK',fase:'consumo_no_confirmado',bloqueado:true};}
 return data as RespuestaVentana;
}
