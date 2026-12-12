import { useEffect, useState } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertDialog,AlertDialogContent,AlertDialogHeader,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction } from '@/components/ui/alert-dialog';
import { CAMPANA_VENTANA_QA,consultarVentana,abrirVentana,cerrarVentana,recursosVentana,enviarVentana,ventanaVigente,horaPeru,motivoVentana,mensajeProcesamiento,revisarFallo,motivoBloqueoVentana,indicadorAceptacionInconsistente } from '@/lib/comercial/ventanaQa';
export default function VentanaQaPanel({id,revision,aceptadas=null}:{id:string;revision:number;aceptadas?:number|null}){
 const qc=useQueryClient();const [ahora,setAhora]=useState(Date.now());const [accion,setAccion]=useState<'abrir'|'enviar'|'revisar'|null>(null);const [confirmo,setConfirmo]=useState(false);const [ocupado,setOcupado]=useState(false);const [aviso,setAviso]=useState('');const [solicitudBloqueada,setSolicitudBloqueada]=useState<string>();const [motivoRevision,setMotivoRevision]=useState('');
 const v=useQuery({queryKey:['ventana-qa',id,revision],queryFn:()=>consultarVentana(id,revision),retry:false,refetchInterval:15000});
 const recursos=useQuery({queryKey:['ventana-qa-recursos'],queryFn:recursosVentana,retry:false,staleTime:30000});
 useEffect(()=>{const t=setInterval(()=>setAhora(Date.now()),1000);return()=>clearInterval(t);},[]);
 const activa=ventanaVigente(v.data,ahora)&&solicitudBloqueada!==v.data?.id;const alcance=id===CAMPANA_VENTANA_QA&&revision===1;
 const bloqueada=motivoBloqueoVentana(v.data,activa);
 async function refrescar(){await Promise.all(['ventana-qa','campana-indicadores','campana-aprobacion','campanas-guardadas'].map(k=>qc.invalidateQueries({queryKey:[k]})));}
 async function ejecutar(a:'abrir'|'enviar'|'cerrar'|'revisar'){
  setOcupado(true);setAviso('');
  try{
   if(a==='abrir'){await abrirVentana(id,revision);setAviso('Ventana abierta. Todavía no se solicitó ningún envío.');}
   if(a==='cerrar'&&v.data?.id){await cerrarVentana(v.data.id);setAviso('Ventana cerrada. Un intento ya autorizado no puede retirarse ni repetirse.');}
   if(a==='revisar'&&v.data?.proceso_id){await revisarFallo(v.data.proceso_id,motivoRevision);setAviso('Revisión registrada. La ventana anterior sigue revocada; no se abrió otra ventana ni se autorizó un envío.');}
   if(a==='enviar'&&v.data?.id){setSolicitudBloqueada(v.data.id);const r=await enviarVentana(id,revision,v.data.id);setAviso(mensajeProcesamiento(r));}
  }catch(e){setAviso(e instanceof Error?e.message:'No se pudo completar la acción.');}
  finally{setOcupado(false);setAccion(null);setConfirmo(false);await refrescar();}
 }
 if(!alcance)return <p className="text-sm text-muted-foreground">Esta campaña no tiene una ventana QA autorizada. La ejecución general sigue apagada.</p>;
 return <section aria-label="Ventana exclusiva QA" className="space-y-3 border-t pt-3">
  <h4 className="font-medium">Ventana exclusiva QA — QA V5 KEVIN · versión 1</h4>
  <p className="text-sm">Destinatario: Kevin Ramos Bonifacio · +51964611716 · contacto 76347399. Un destinatario y un único intento.</p>
  <p className="text-sm">Salesbot 209475 · plantilla 145739 · fuente WhatsApp 31554.</p>
  <dl className="text-sm space-y-1"><div><dt className="inline font-medium">Estado: </dt><dd className="inline">{v.isPending?'Consultando…':v.isError?'No se pudo consultar':v.data?.estado_actual==='abierta'&&!activa?'bloqueada o vencida':v.data?.estado_actual}</dd></div><div><dt className="inline font-medium">Vencimiento: </dt><dd className="inline">{horaPeru(v.data?.expira_at)}</dd></div></dl>
  {bloqueada&&<p className="text-sm">{bloqueada}</p>}
  {v.data?.proceso_estado&&<p role="status" className="text-sm">{mensajeProcesamiento({fase:v.data.proceso_estado,codigo:v.data.proceso_codigo})}</p>}
  {indicadorAceptacionInconsistente(v.data,aceptadas)&&<p role="alert" className="text-sm">El proceso registra aceptación, pero el indicador no la refleja. Revise el resultado persistido; no vuelva a enviar.</p>}
  <p className="text-xs text-muted-foreground">Máximo 30 minutos, nunca más allá de la autorización QA. El servidor cierra el permiso por vencimiento o consumo, sin cron. No se habilita programación ni ejecución comercial general.</p>
  <p className="text-sm">Kommo: {recursos.isPending?'Verificando recursos…':recursos.isError?'No se pudo verificar.':recursos.data?.ok?'Contacto y plantilla/canal verificados por API.':motivoVentana(recursos.data?.codigo)}</p>
  <p className="text-xs text-muted-foreground">La API no muestra pasos ni disparadores del Salesbot. Antes de abrir, compruebe en Kommo que usa únicamente esta plantilla, este canal y el contacto individual, sin disparadores.</p>
  <div className="flex flex-wrap gap-2">
   <Button variant="outline" disabled={ocupado||!v.data?.puede_abrir||!recursos.data?.ok} onClick={()=>{setAccion('abrir');setConfirmo(false);}}>Abrir ventana QA de hasta 30 minutos</Button>
   <Button disabled={ocupado||!activa||!recursos.data?.ok} onClick={()=>{setAccion('enviar');setConfirmo(false);}}>Envío controlado QA</Button>
   <Button variant="outline" disabled={ocupado||v.data?.estado_actual!=='abierta'} onClick={()=>void ejecutar('cerrar')}>Cerrar ventana QA</Button>
   {v.data?.puede_revisar&&<Button variant="outline" disabled={ocupado} onClick={()=>{setAccion('revisar');setConfirmo(false);setMotivoRevision('');}}>Revisar fallo previo (sin abrir)</Button>}
   <Button variant="ghost" disabled={ocupado} onClick={()=>{void v.refetch();void recursos.refetch();}}>Actualizar verificación QA</Button>
  </div>
  {aviso&&<p role="status" className="text-sm">{aviso}</p>}
  <AlertDialog open={accion!==null} onOpenChange={o=>{if(!o&&!ocupado)setAccion(null);}}><AlertDialogContent>
   <AlertDialogHeader><AlertDialogTitle>{accion==='revisar'?'Revisar el fallo anterior sin abrir una ventana':accion==='abrir'?'Abrir ventana exclusiva QA':'Solicitar el único envío QA'}</AlertDialogTitle><AlertDialogDescription>{accion==='revisar'?'Solo un fallo confirmado antes del consumo puede revisarse. El servidor comprueba que no hubo consumo ni solicitud. Esto no abre una ventana ni modifica el destinatario o la autorización QA. Una nueva apertura requiere autorización expresa.':accion==='abrir'?'Abrir no envía mensajes. Autoriza únicamente QA V5 KEVIN, versión 1, contacto 76347399 y +51964611716, durante un máximo de 30 minutos.':'Esta acción consume la ventana y la autorización QA antes de solicitar a Kommo el envío. Si el resultado es incierto no se reintenta.'}</AlertDialogDescription></AlertDialogHeader>
   {accion==='revisar'&&<label className="text-sm">Motivo de revisión<textarea className="mt-1 w-full rounded-md border bg-background p-2" value={motivoRevision} onChange={e=>setMotivoRevision(e.target.value)}/></label>}
   <label className="flex items-start gap-2 text-sm"><Checkbox checked={confirmo} onCheckedChange={c=>setConfirmo(c===true)}/>{accion==='revisar'?'He revisado la evidencia de que el fallo ocurrió antes del consumo y no autorizo un envío con esta revisión.':accion==='abrir'?'Confirmo la configuración individual del Salesbot 209475 en Kommo, plantilla 145739, canal 31554 y ausencia de disparadores.':'Confirmo que el destinatario es Kevin y autorizo un único intento.'}</label>
   <AlertDialogFooter><AlertDialogCancel disabled={ocupado}>Cancelar</AlertDialogCancel><AlertDialogAction disabled={ocupado||!confirmo||(accion==='enviar'&&!activa)||(accion==='revisar'&&motivoRevision.trim().length<10)} onClick={e=>{e.preventDefault();if(accion)void ejecutar(accion);}}>{accion==='revisar'?'Registrar revisión (sin abrir)':accion==='abrir'?'Confirmar apertura (sin envío)':'Solicitar envío'}</AlertDialogAction></AlertDialogFooter>
  </AlertDialogContent></AlertDialog>
 </section>;
}
