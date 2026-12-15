import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import type { CampanaGuardada } from '@/lib/comercial/campanasAlmacen';
import { consultarCartera, segmentarCartera, MOTIVOS_CARTERA } from '@/lib/comercial/campanasCartera';
import { ETIQUETAS_DESTINATARIO, ESTADOS_DESTINATARIO, MOTIVOS_EXCLUSION_ENVIO, indicadoresCampana } from '@/lib/comercial/campanasEjecucion';
import { accionesDisponibles, cicloCampanas, mensajeEjecucion, QA_KOMMO, TEXTO_PLANTILLA_APROBADO, type Accion, type AccionEnvio, type ResultadoQA } from '@/lib/comercial/campanasCiclo';
import VentanaQaPanel from './VentanaQaPanel';

const ESTADO_LABEL: Record<string, string> = { borrador: 'Borrador', en_revision: 'En revisión', aprobada: 'Aprobada', programada: 'Programada', en_ejecucion: 'En ejecución', pausada: 'Pausada', cancelada: 'Cancelada', finalizada: 'Finalizada', archivada: 'Archivada' };
const MENSAJES_ERROR: [RegExp, string][] = [
  [/CAMPAÑA_CAMBIO/, 'La campaña cambió mientras la revisaba. Se actualizó la información; vuelva a intentarlo.'],
  [/ENVIO_DESHABILITADO/, mensajeEjecucion('ENVIO_DESHABILITADO')], [/FUERA_DE_VIGENCIA/, mensajeEjecucion('FUERA_DE_VIGENCIA')], [/PROMOCION_CAMBIO/, mensajeEjecucion('PROMOCION_CAMBIO')], [/SIN_PENDIENTES/, mensajeEjecucion('SIN_PENDIENTES')],
  [/Sin destinatarios habilitados/, 'No hay destinatarios habilitados: ningún cliente tiene consentimiento acreditado y vigente.'],
  [/Promoción no utilizable|Versión de promoción/, 'La promoción vinculada está inactiva, vencida o cambió de versión. Edite la campaña.'],
  [/Aprobación inexistente/, 'La aprobación no existe o quedó invalidada por un cambio.'],
];
const traducir = (e: unknown) => { const m = e instanceof Error ? e.message : String(e); return MENSAJES_ERROR.find(([r]) => r.test(m))?.[1] ?? m; };

export default function CampanaCicloPanel({ campana, esAdmin, onEditar, onCerrar }: { campana: CampanaGuardada; esAdmin: boolean; onEditar: () => void; onCerrar: () => void }) {
  const qc = useQueryClient();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(''); const [aviso, setAviso] = useState('');
  const [qaAbierto, setQaAbierto] = useState(false); const [qaConfirmo, setQaConfirmo] = useState(false);
  const [qaResultado, setQaResultado] = useState<ResultadoQA | null>(null);
  const [confirmar, setConfirmar] = useState<AccionEnvio | 'cancelar' | null>(null); const [confirmo, setConfirmo] = useState(false);
  const c = campana.contenido;
  const ind = useQuery({ queryKey: ['campana-indicadores', campana.id, campana.revision], queryFn: () => cicloCampanas.indicadores(campana.id), refetchInterval: campana.estado === 'en_ejecucion' ? 5000 : false });
  // Estado privado de ejecución: interruptor general, proceso del servidor, bloqueo y exclusiones reales.
  const ejec = useQuery({ queryKey: ['campana-ejecucion', campana.id, campana.revision], queryFn: () => cicloCampanas.estadoEjecucion(campana.id), retry: false, refetchInterval: campana.estado === 'en_ejecucion' ? 5000 : false });
  const envio = confirmar !== null && confirmar !== 'cancelar';
  const recursos = useQuery({ queryKey: ['campana-recursos-kommo'], queryFn: cicloCampanas.recursos, enabled: envio, retry: false, staleTime: 0, gcTime: 0 });
  const aprob = useQuery({ queryKey: ['campana-aprobacion', campana.id, campana.revision], queryFn: async () => {
    const { data, error: e } = await supabase.from('campana_aprobaciones').select('id,destinatarios,plantilla_id,promocion_version,created_at').eq('campana_id', campana.id).eq('campana_revision', campana.revision).maybeSingle();
    if (e) throw e; return data;
  } });
  const cartera = useQuery({ queryKey: ['campanas-cartera-v2'], queryFn: consultarCartera, staleTime: 60_000, retry: false });
  const resumen = cartera.data ? segmentarCartera(cartera.data.clasificacion, cartera.data.cumpleanos, c, cartera.data.consentimientos, cartera.data.telefonos, undefined, cartera.data.bajas) : null;
  const totales = indicadoresCampana(ind.data ?? []);
  const preparada = (ind.data ?? []).some((f) => f.total > 0);
  const aprobacionVigente = !!aprob.data && ['aprobada', 'programada', 'en_ejecucion', 'pausada'].includes(campana.estado);
  const pendientes = ejec.data?.pendientes ?? totales.pendiente;
  // Entre lote y lote hay unos segundos sin proceso activo: solo se considera detenido tras 30 s sin actividad.
  const detenido = campana.estado === 'en_ejecucion' && !!ejec.data && ejec.data.trabajador_activo === false && pendientes > 0 && (!ejec.data.ultimo_at || Date.now() - Date.parse(ejec.data.ultimo_at) > 30_000);
  const acciones = accionesDisponibles(campana.estado, { esAdmin, audienciaPreparada: preparada, pendientes, aprobacionVigente, envioHabilitado: ejec.data?.envio_habilitado ?? null, trabajadorActivo: !detenido, bloqueo: ejec.data?.bloqueo ?? null });
  // El servidor finaliza o pausa por sí mismo: al detectarlo se recarga la lista para mostrar el estado real.
  const estadoServidor = ejec.data?.estado;
  useEffect(() => { if (estadoServidor && estadoServidor !== campana.estado) void qc.invalidateQueries({ queryKey: ['campanas-guardadas'] }); }, [estadoServidor, campana.estado, qc]);
  const lecturaFallida = ind.isError || aprob.isError;

  async function refrescar() { await Promise.all(['campanas-guardadas', 'campana-indicadores', 'campana-aprobacion', 'campana-historial', 'campana-ejecucion'].map((k) => qc.invalidateQueries({ queryKey: [k] }))); }
  async function ejecutar(a: Accion) {
    if (a === 'editar') { onEditar(); return; }
    if (a === 'envio_qa') { setQaConfirmo(false); setQaResultado(null); setQaAbierto(true); return; }
    if (a === 'ejecutar' || a === 'reanudar' || a === 'continuar' || (a === 'cancelar' && campana.estado !== 'borrador')) { setConfirmo(false); setError(''); setAviso(''); setConfirmar(a); return; }
    await aplicar(a);
  }
  async function aplicar(a: Accion) {
    setOcupado(true); setError(''); setAviso('');
    try {
      if (a === 'preparar') { const n = await cicloCampanas.preparar(campana.id, campana.revision, resumen?.potencialesIds ?? []); setAviso(`Audiencia preparada: ${n} destinatario(s) habilitado(s); el resto quedó excluido con su motivo.`); }
      else if (a === 'aprobar') { await cicloCampanas.aprobar(campana.id, campana.revision); setAviso('Campaña aprobada para esta versión, audiencia y plantilla.'); }
      else { const destino = { revision: 'en_revision', volver_borrador: 'borrador', programar: 'programada', ejecutar: 'en_ejecucion', pausar: 'pausada', reanudar: 'en_ejecucion', cancelar: 'cancelada', archivar: 'archivada' }[a];
        if (a === 'archivar' || (a === 'cancelar' && campana.estado === 'borrador')) {
          const { error: e } = await supabase.rpc('guardar_campana_v5', { p_id: campana.id, p_contenido: c as never, p_revision: campana.revision, p_estado: destino! }); if (e) throw new Error(e.message);
        } else await cicloCampanas.transicion(campana.id, campana.revision, destino as never);
      }
    } catch (e) { setError(traducir(e)); } finally { setOcupado(false); await refrescar(); }
  }
  async function confirmarAccion() {
    const a = confirmar; if (!a || !confirmo) return;
    if (a === 'cancelar') { setConfirmar(null); await aplicar('cancelar'); return; }
    setOcupado(true); setError(''); setAviso('');
    try {
      const r = await cicloCampanas.ejecucion(campana.id, campana.revision, a, pendientes, true);
      if (r.ok) setAviso(mensajeEjecucion(r.codigo)); else setError(mensajeEjecucion(r.codigo));
    } catch (e) { setError(traducir(e)); } finally { setOcupado(false); setConfirmar(null); await refrescar(); }
  }
  async function enviarQA() {
    setOcupado(true);
    try { setQaResultado(await cicloCampanas.envioQA(campana.id, qaConfirmo)); } catch (e) { setQaResultado({ tipo: 'bloqueado', mensaje: traducir(e) }); }
    finally { setOcupado(false); await refrescar(); }
  }

  return <section aria-label="Gestión de campaña" className="space-y-4 rounded-lg border p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold break-words">{c.nombre}</h3><Badge>{ESTADO_LABEL[campana.estado]}</Badge><Badge variant="outline">Versión {campana.revision}</Badge></div><Button variant="ghost" onClick={onCerrar}>Cerrar gestión</Button></div>
    <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      <div><dt className="text-xs text-muted-foreground">Plantilla aprobada de WhatsApp</dt><dd>{QA_KOMMO.plantillaNombre} · Marketing</dd></div>
      <div><dt className="text-xs text-muted-foreground">Promoción vinculada</dt><dd>{c.promocion ? `${c.promocion.nombre} · v${c.promocion.version}` : 'Sin promoción'}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Envío general</dt><dd>{ejec.isLoading ? 'Consultando…' : ejec.isError ? 'No se pudo consultar' : ejec.data?.envio_habilitado ? `Habilitado · límite de ${ejec.data.frecuencia_dias} días entre campañas` : 'Apagado'}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Aprobación</dt><dd>{aprob.isLoading ? 'Consultando…' : aprob.data ? `Vigente para la versión ${campana.revision} · ${aprob.data.destinatarios} destinatario(s)` : 'Sin aprobación para esta versión'}</dd></div>
    </dl>
    <div className="space-y-2 border-t pt-3"><h4 className="text-sm font-medium">Mensaje que recibirá el cliente</h4>
      <p className="whitespace-pre-line rounded-md border bg-muted/40 p-3 text-sm">{TEXTO_PLANTILLA_APROBADO}</p>
      <p className="text-xs text-muted-foreground">Es el texto fijo de la plantilla aprobada por WhatsApp; es lo único que se envía.{c.mensaje ? ' La nota interna de la campaña no se envía.' : ''}{c.promocion ? ` La plantilla no menciona la promoción «${c.promocion.nombre}»: el cliente no verá el descuento en el mensaje. Anunciar un descuento requiere otra plantilla aprobada.` : ''}</p>
    </div>
    <div className="space-y-2 border-t pt-3"><h4 className="text-sm font-medium">Audiencia antes de aprobar</h4>
      {cartera.isLoading ? <p className="text-sm">Consultando cartera…</p> : cartera.isError ? <p role="alert" className="text-sm text-destructive">No se pudo consultar la cartera. No equivale a cero clientes. <Button variant="link" onClick={() => cartera.refetch()}>Reintentar</Button></p> : resumen && <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Cumplen los filtros', resumen.potenciales], ['Consentimientos acreditados', resumen.conConsentimiento], ['Destinatarios preparados', ind.isLoading ? 'Consultando…' : ind.isError ? 'No disponible' : totales.preparados], ['Excluidos al preparar', ind.isLoading ? 'Consultando…' : ind.isError ? 'No disponible' : totales.excluido]].map(([l, v]) => <div key={l}><p className="text-xs text-muted-foreground">{l}</p><p className="text-xl font-semibold">{v}</p></div>)}</div>
        <details className="text-sm"><summary>Motivos de exclusión</summary><ul className="mt-1 space-y-1">{Object.entries(resumen.motivos).filter(([m]) => m !== 'envio_no_disponible').map(([m, n]) => <li key={m}>{MOTIVOS_CARTERA[m] ?? m}: {n}</li>)}</ul></details></>}
    </div>
    <div className="space-y-2 border-t pt-3"><h4 className="text-sm font-medium">Resultados de envío</h4>
      {ind.isLoading || aprob.isLoading ? <p className="text-sm">Consultando resultados…</p> : lecturaFallida ? <p role="alert" className="text-sm text-destructive">No se pudieron consultar los resultados. No equivale a cero. <Button variant="link" onClick={refrescar}>Reintentar</Button></p> :
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{ESTADOS_DESTINATARIO.filter((e) => e !== 'procesando' || totales.procesando > 0).map((e) => <div key={e}><p className="text-xs text-muted-foreground">{ETIQUETAS_DESTINATARIO[e]}</p><p className="text-xl font-semibold">{totales[e]}</p></div>)}</div>}
      {campana.estado === 'en_ejecucion' && ejec.data && <p role="status" className="text-sm font-medium">{detenido ? 'El procesamiento se detuvo antes de terminar. Pulse «Continuar procesamiento».' : pendientes > 0 ? `El servidor está procesando la campaña: quedan ${pendientes} pendiente(s). Puede cerrar esta pestaña; use Pausar o Cancelar para detener lo que aún no se envió.` : 'Cerrando la campaña…'}</p>}
      {campana.estado === 'pausada' && ejec.data?.ultimo_codigo && !['INICIADA', 'REANUDADA', 'LOTE_COMPLETO'].includes(ejec.data.ultimo_codigo) && <p role="status" className="text-sm">Motivo de la pausa: {mensajeEjecucion(ejec.data.ultimo_codigo)}</p>}
      {ejec.data?.exclusiones && Object.keys(ejec.data.exclusiones).length > 0 && <details className="text-sm"><summary>Excluidos por motivo</summary><ul className="mt-1 space-y-1">{Object.entries(ejec.data.exclusiones).map(([m, n]) => <li key={m}>{MOTIVOS_EXCLUSION_ENVIO[m] ?? m}: {n}</li>)}</ul></details>}
      <p className="text-xs text-muted-foreground">«Aceptada por Kommo» solo significa que Kommo recibió la solicitud. Kommo no informa entrega ni lectura por mensaje. Una entrega acreditada requiere evidencia independiente.</p>
    </div>
    {acciones.length > 0 && <div className="space-y-2 border-t pt-3"><div className="flex flex-wrap gap-2">{acciones.map((a) => <Button key={a.accion} size="sm" variant={a.accion === 'cancelar' || a.accion === 'archivar' ? 'ghost' : 'outline'} disabled={ocupado || !a.habilitada || (a.accion === 'preparar' && !resumen)} title={a.motivo} onClick={() => ejecutar(a.accion)}>{a.etiqueta}</Button>)}</div>
      <ul className="space-y-1 text-xs text-muted-foreground">{acciones.filter((a) => a.motivo).map((a) => <li key={a.accion}>{a.etiqueta}: {a.motivo}</li>)}</ul></div>}
    {acciones.length === 0 && <p className="text-sm text-muted-foreground">Esta campaña no admite más acciones.</p>}
    {esAdmin && <VentanaQaPanel id={campana.id} revision={campana.revision} aceptadas={ind.isLoading || ind.isError ? null : totales.solicitud_aceptada} />}
    {aviso && <p role="status" className="text-sm">{aviso}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <AlertDialog open={confirmar !== null} onOpenChange={(o) => { if (!o && !ocupado) setConfirmar(null); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{confirmar === 'cancelar' ? 'Cancelar campaña' : confirmar === 'continuar' ? 'Continuar procesamiento' : confirmar === 'reanudar' ? 'Reanudar campaña' : 'Ejecutar campaña'}</AlertDialogTitle><AlertDialogDescription asChild><div className="space-y-2 text-sm">
        {confirmar === 'cancelar' ? <><p>Se cancelará «{c.nombre}». Los {pendientes} destinatario(s) que aún no se enviaron no recibirán el mensaje.</p><p>No se puede deshacer ni retirar lo ya aceptado por Kommo.</p></> : <>
          <p>Se pedirá a Kommo enviar la plantilla <strong>{QA_KOMMO.plantillaNombre}</strong> (WhatsApp · Marketing) a hasta <strong>{pendientes} destinatario(s)</strong> pendientes de «{c.nombre}», versión {campana.revision}.</p>
          <p className="whitespace-pre-line rounded-md border bg-muted/40 p-2 text-foreground">{TEXTO_PLANTILLA_APROBADO}</p>
          {(c.mensaje || c.promocion) && <p>{c.mensaje ? 'La nota interna de la campaña no se envía. ' : ''}{c.promocion ? `La plantilla no menciona la promoción «${c.promocion.nombre}».` : ''}</p>}
          <p>Cada destinatario se vuelve a comprobar justo antes de su envío: consentimiento vigente para el número exacto, BAJA, teléfono del contacto en Kommo y límite de {ejec.data?.frecuencia_dias ?? 30} días entre campañas. Quien no cumpla queda excluido con su motivo. Un resultado incierto no se repite.</p>
          <p>El envío se procesa en el servidor aunque cierre esta pestaña. Kommo no informa entrega ni lectura.</p>
          <p role="status" className="font-medium">Kommo: {recursos.isFetching ? 'verificando Salesbot y plantilla…' : recursos.data?.ok ? 'Salesbot activo y plantilla aprobada verificados ahora.' : mensajeEjecucion(recursos.data?.codigo ?? 'KOMMO_NO_DISPONIBLE')}</p>
        </>}
      </div></AlertDialogDescription></AlertDialogHeader>
      <label className="flex items-start gap-2 text-sm"><Checkbox checked={confirmo} onCheckedChange={(v) => setConfirmo(v === true)}/>{confirmar === 'cancelar' ? 'Confirmo la cancelación de la campaña' : `Confirmo el envío de esta plantilla a ${pendientes} destinatario(s)`}</label>
      <AlertDialogFooter><AlertDialogCancel disabled={ocupado}>Volver</AlertDialogCancel><AlertDialogAction disabled={ocupado || !confirmo || (envio && (!recursos.data?.ok || recursos.isFetching || pendientes === 0 && confirmar === 'ejecutar'))} onClick={(e) => { e.preventDefault(); void confirmarAccion(); }}>{confirmar === 'cancelar' ? 'Cancelar campaña' : 'Confirmar envío'}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
    <AlertDialog open={qaAbierto} onOpenChange={(o) => !ocupado && setQaAbierto(o)}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>Envío controlado QA</AlertDialogTitle><AlertDialogDescription asChild><div className="space-y-2 text-sm">
        <p>Se pedirá a Kommo un único mensaje con la plantilla {QA_KOMMO.plantillaNombre} al contacto QA autorizado ({QA_KOMMO.contacto}) de la campaña «{c.nombre}», versión {campana.revision}.</p>
        <p>Solo se procesa si existe una autorización QA separada y vigente (máximo 48 horas), vinculada a esta versión, contacto y teléfono, y la audiencia tiene exactamente ese destinatario. La única confirmación consume la autorización incluso si el resultado es incierto; no se reintenta.</p>
        {qaResultado && <p role="status" className="font-medium">{qaResultado.mensaje}</p>}
      </div></AlertDialogDescription></AlertDialogHeader>
      {!qaResultado && <label className="flex items-center gap-2 text-sm"><Checkbox checked={qaConfirmo} onCheckedChange={(v) => setQaConfirmo(v === true)}/>Confirmo que el destinatario es el contacto QA autorizado</label>}
      <AlertDialogFooter><AlertDialogCancel disabled={ocupado}>Cerrar</AlertDialogCancel>{!qaResultado && <AlertDialogAction disabled={!qaConfirmo || ocupado} onClick={(e) => { e.preventDefault(); void enviarQA(); }}>Solicitar envío</AlertDialogAction>}</AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </section>;
}
