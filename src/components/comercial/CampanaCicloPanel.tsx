import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import type { CampanaGuardada } from '@/lib/comercial/campanasAlmacen';
import { consultarCartera, segmentarCartera, MOTIVOS_CARTERA } from '@/lib/comercial/campanasCartera';
import { ETIQUETAS_DESTINATARIO, ESTADOS_DESTINATARIO, indicadoresCampana } from '@/lib/comercial/campanasEjecucion';
import { accionesDisponibles, cicloCampanas, QA_KOMMO, type Accion, type ResultadoQA } from '@/lib/comercial/campanasCiclo';
import VentanaQaPanel from './VentanaQaPanel';

const ESTADO_LABEL: Record<string, string> = { borrador: 'Borrador', en_revision: 'En revisión', aprobada: 'Aprobada', programada: 'Programada', en_ejecucion: 'En ejecución', pausada: 'Pausada', cancelada: 'Cancelada', finalizada: 'Finalizada', archivada: 'Archivada' };
const MENSAJES_ERROR: [RegExp, string][] = [
  [/CAMPAÑA_CAMBIO/, 'La campaña cambió mientras la revisaba. Se actualizó la información; vuelva a intentarlo.'],
  [/ENVIO_DESHABILITADO/, 'La ejecución real no está autorizada.'], [/Sin destinatarios habilitados/, 'No hay destinatarios habilitados: ningún cliente tiene consentimiento acreditado y vigente.'],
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
  const c = campana.contenido;
  const ind = useQuery({ queryKey: ['campana-indicadores', campana.id, campana.revision], queryFn: () => cicloCampanas.indicadores(campana.id) });
  const aprob = useQuery({ queryKey: ['campana-aprobacion', campana.id, campana.revision], queryFn: async () => {
    const { data, error: e } = await supabase.from('campana_aprobaciones').select('id,destinatarios,plantilla_id,promocion_version,created_at').eq('campana_id', campana.id).eq('campana_revision', campana.revision).maybeSingle();
    if (e) throw e; return data;
  } });
  const cartera = useQuery({ queryKey: ['campanas-cartera-v2'], queryFn: consultarCartera, staleTime: 60_000, retry: false });
  const resumen = cartera.data ? segmentarCartera(cartera.data.clasificacion, cartera.data.cumpleanos, c, cartera.data.consentimientos, cartera.data.telefonos, undefined, cartera.data.bajas) : null;
  const totales = indicadoresCampana(ind.data ?? []);
  const preparada = (ind.data ?? []).some((f) => f.total > 0);
  const aprobacionVigente = !!aprob.data && ['aprobada', 'programada', 'en_ejecucion', 'pausada'].includes(campana.estado);
  const acciones = accionesDisponibles(campana.estado, { esAdmin, audienciaPreparada: preparada, pendientes: totales.pendiente, aprobacionVigente });
  const lecturaFallida = ind.isError || aprob.isError;

  async function refrescar() { await Promise.all(['campanas-guardadas', 'campana-indicadores', 'campana-aprobacion', 'campana-historial'].map((k) => qc.invalidateQueries({ queryKey: [k] }))); }
  async function ejecutar(a: Accion) {
    if (a === 'editar') { onEditar(); return; }
    if (a === 'envio_qa') { setQaConfirmo(false); setQaResultado(null); setQaAbierto(true); return; }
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
  async function enviarQA() {
    setOcupado(true);
    try { setQaResultado(await cicloCampanas.envioQA(campana.id, qaConfirmo)); } catch (e) { setQaResultado({ tipo: 'bloqueado', mensaje: traducir(e) }); }
    finally { setOcupado(false); await refrescar(); }
  }

  return <section aria-label="Gestión de campaña" className="space-y-4 rounded-lg border p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold break-words">{c.nombre}</h3><Badge>{ESTADO_LABEL[campana.estado]}</Badge><Badge variant="outline">Versión {campana.revision}</Badge></div><Button variant="ghost" onClick={onCerrar}>Cerrar gestión</Button></div>
    <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      <div><dt className="text-xs text-muted-foreground">Plantilla aprobada en WhatsApp</dt><dd>{QA_KOMMO.plantillaNombre} · Marketing</dd></div>
      <div><dt className="text-xs text-muted-foreground">Promoción vinculada</dt><dd>{c.promocion ? `${c.promocion.nombre} · v${c.promocion.version}` : 'Sin promoción'}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Aprobación</dt><dd>{aprob.isLoading ? 'Consultando…' : aprob.data ? `Vigente para la versión ${campana.revision} · ${aprob.data.destinatarios} destinatario(s)` : 'Sin aprobación para esta versión'}</dd></div>
    </dl>
    <div className="space-y-2 border-t pt-3"><h4 className="text-sm font-medium">Audiencia antes de aprobar</h4>
      {cartera.isLoading ? <p className="text-sm">Consultando cartera…</p> : cartera.isError ? <p role="alert" className="text-sm text-destructive">No se pudo consultar la cartera. No equivale a cero clientes. <Button variant="link" onClick={() => cartera.refetch()}>Reintentar</Button></p> : resumen && <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Cumplen los filtros', resumen.potenciales], ['Consentimientos acreditados', resumen.conConsentimiento], ['Destinatarios preparados', ind.isLoading ? 'Consultando…' : ind.isError ? 'No disponible' : totales.preparados], ['Excluidos al preparar', ind.isLoading ? 'Consultando…' : ind.isError ? 'No disponible' : totales.excluido]].map(([l, v]) => <div key={l}><p className="text-xs text-muted-foreground">{l}</p><p className="text-xl font-semibold">{v}</p></div>)}</div>
        <details className="text-sm"><summary>Motivos de exclusión</summary><ul className="mt-1 space-y-1">{Object.entries(resumen.motivos).filter(([m]) => m !== 'envio_no_disponible').map(([m, n]) => <li key={m}>{MOTIVOS_CARTERA[m] ?? m}: {n}</li>)}</ul></details></>}
    </div>
    <div className="space-y-2 border-t pt-3"><h4 className="text-sm font-medium">Resultados de envío</h4>
      {ind.isLoading || aprob.isLoading ? <p className="text-sm">Consultando resultados…</p> : lecturaFallida ? <p role="alert" className="text-sm text-destructive">No se pudieron consultar los resultados. No equivale a cero. <Button variant="link" onClick={refrescar}>Reintentar</Button></p> :
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{ESTADOS_DESTINATARIO.filter((e) => e !== 'procesando' || totales.procesando > 0).map((e) => <div key={e}><p className="text-xs text-muted-foreground">{ETIQUETAS_DESTINATARIO[e]}</p><p className="text-xl font-semibold">{totales[e]}</p></div>)}</div>}
      <p className="text-xs text-muted-foreground">«Aceptada por Kommo» solo significa que Kommo recibió la solicitud. Kommo no informa entrega ni lectura por mensaje. Una entrega acreditada requiere evidencia independiente.</p>
    </div>
    {acciones.length > 0 && <div className="space-y-2 border-t pt-3"><div className="flex flex-wrap gap-2">{acciones.map((a) => <Button key={a.accion} size="sm" variant={a.accion === 'cancelar' || a.accion === 'archivar' ? 'ghost' : 'outline'} disabled={ocupado || !a.habilitada || (a.accion === 'preparar' && !resumen)} title={a.motivo} onClick={() => ejecutar(a.accion)}>{a.etiqueta}</Button>)}</div>
      <ul className="space-y-1 text-xs text-muted-foreground">{acciones.filter((a) => a.motivo).map((a) => <li key={a.accion}>{a.etiqueta}: {a.motivo}</li>)}</ul></div>}
    {acciones.length === 0 && <p className="text-sm text-muted-foreground">Esta campaña no admite más acciones.</p>}
    {esAdmin && <VentanaQaPanel id={campana.id} revision={campana.revision} aceptadas={ind.isLoading || ind.isError ? null : totales.solicitud_aceptada} />}
    {aviso && <p role="status" className="text-sm">{aviso}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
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
