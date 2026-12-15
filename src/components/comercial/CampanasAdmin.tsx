import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Eye, Save, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { CATEGORIAS, CATEGORIA_LABEL, hoyLima } from '@/lib/comercial/clasificacion';
import type { Promocion } from '@/lib/comercial/promociones';
import { MOTIVOS_CAMPANA, puedeAdministrarCampanas, simularAudiencia, validarBorrador, type Campana } from '@/lib/comercial/campanas';
import { consultarCartera, segmentarCartera, MOTIVOS_CARTERA } from '@/lib/comercial/campanasCartera';
import { ALMACEN_CAMPANAS_HABILITADO, almacenCampanas, duplicarCampana } from '@/lib/comercial/campanasAlmacen';
import CampanaCicloPanel from './CampanaCicloPanel';
import { audienciaSintetica } from '@/lib/comercial/campanasFixtures';
import { cicloCampanas, TEXTO_PLANTILLA_APROBADO } from '@/lib/comercial/campanasCiclo';

const SEGMENTOS = CATEGORIAS.filter(c => c !== 'excluido' && c !== 'pendiente_revision');
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
function nuevaCampana(): Campana {
  const hoy = hoyLima();
  return { id: crypto.randomUUID(), nombre: '', descripcion: '', objetivo: '', segmentos: [], meses: [], promocion: null, mensaje: '', plantilla: '', desde: hoy, hasta: hoy, programacion: '', estado: 'borrador' };
}

export default function CampanasAdmin() {
  const { isAdmin, loading } = useAuth();
  const permitido = puedeAdministrarCampanas(isAdmin, loading);
  const qc = useQueryClient();
  const [ocupado, setOcupado] = useState(false);
  const [historialId, setHistorialId] = useState<string | null>(null);
  const [gestionId, setGestionId] = useState<string | null>(null);
  const historial = useQuery({ queryKey: ['campana-historial', historialId], enabled: permitido && ALMACEN_CAMPANAS_HABILITADO && !!historialId, queryFn: async () => {
    const { data,error } = await supabase.from('campana_cambios').select('id,user_id,created_at,antes,despues').eq('campana_id',historialId!).order('created_at',{ ascending:false }).limit(50);
    if (error) throw error; return data ?? [];
  } });
  const config = useQuery({ queryKey: ['campana-ejecucion', 'config'], enabled: permitido, queryFn: () => cicloCampanas.estadoEjecucion(null), retry: false });
  const [dias, setDias] = useState(''); const [avisoDias, setAvisoDias] = useState('');
  async function guardarFrecuencia() {
    const n = Number(dias); setAvisoDias('');
    if (!Number.isInteger(n) || n < 1 || n > 365) { setAvisoDias('Indique un número entero entre 1 y 365 días.'); return; }
    setOcupado(true);
    try { await cicloCampanas.fijarFrecuencia(n); setDias(''); setAvisoDias(`Límite guardado: ${n} días.`); await qc.invalidateQueries({ queryKey: ['campana-ejecucion'] }); }
    catch { setAvisoDias('No se pudo guardar el límite.'); } finally { setOcupado(false); }
  }
  const [revisionEditando, setRevisionEditando] = useState<number | null>(null);
  const guardadas = useQuery({ queryKey: ['campanas-guardadas'], enabled: permitido && ALMACEN_CAMPANAS_HABILITADO, queryFn: almacenCampanas.listar });
  const [estados, setEstados] = useState<Record<string, 'cancelada' | 'archivada'>>({});
  const [draft, setDraft] = useState<Campana | null>(null);
  const [borradores, setBorradores] = useState<Campana[]>([]);
  const [fuente, setFuente] = useState<'sintetica' | 'real'>('real');
  const [fecha, setFecha] = useState(hoyLima);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState<ReturnType<typeof simularAudiencia> | null>(null);
  const [carteraVisible, setCarteraVisible] = useState(false);
  const promos = useQuery({ queryKey: ['campanas-promociones'], enabled: permitido, queryFn: async () => {
    const { data, error: err } = await supabase.from('promociones').select('*').order('nombre');
    if (err) throw err; return (data ?? []) as Promocion[];
  } });
  const cartera = useQuery({ queryKey: ['campanas-cartera-v2'], enabled: permitido && carteraVisible, queryFn: consultarCartera, staleTime: 60_000, retry: false });
  const resumen = cartera.data && draft ? segmentarCartera(cartera.data.clasificacion, cartera.data.cumpleanos, draft, cartera.data.consentimientos, cartera.data.telefonos, undefined, cartera.data.bajas) : null;
  if (!permitido) return null;
  function actualizar(patch: Partial<Campana>) { setDraft(c => c ? { ...c, ...patch } : null); setResultado(null); setCarteraVisible(false); setError(''); }
  async function guardar() {
    if (!draft) return;
    const err = validarBorrador(draft); if (err) { setError(err); return; }
    if (ALMACEN_CAMPANAS_HABILITADO) {
      setOcupado(true);
      try { await almacenCampanas.guardar(draft, revisionEditando); await Promise.all([qc.invalidateQueries({ queryKey: ['campanas-guardadas'] }), qc.invalidateQueries({ queryKey: ['campana-historial'] })]); }
      catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); return; }
      finally { setOcupado(false); }
    } else setBorradores(rows => [...rows.filter(c => c.id !== draft.id), { ...draft, estado: 'borrador' }]);
    setDraft(null); setResultado(null); setError(''); setCarteraVisible(false);
  }
  function previsualizar() {
    if (!draft) return;
    const err = validarBorrador(draft); if (err) { setError(err); return; }
    setError('');
    if (fuente === 'real') { setResultado(null); setCarteraVisible(true); return; }
    const actual = draft.promocion ? promos.data?.find(p => p.id === draft.promocion?.id) ?? null : null;
    setResultado(simularAudiencia(draft, audienciaSintetica(), fecha, actual));
  }
  async function cambiarEstado(c: Campana, estado: 'cancelada' | 'archivada') {
    if (!ALMACEN_CAMPANAS_HABILITADO) { setEstados(prev => ({ ...prev, [c.id]: estado })); return; }
    setOcupado(true); setError('');
    try { await almacenCampanas.cambiarEstado(guardadas.data!.find(row => row.id === c.id)!, estado); await Promise.all([qc.invalidateQueries({ queryKey: ['campanas-guardadas'] }), qc.invalidateQueries({ queryKey: ['campana-historial'] })]); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cambiar el estado.'); }
    finally { setOcupado(false); }
  }
  const listado = ALMACEN_CAMPANAS_HABILITADO ? (guardadas.data ?? []).map(row => row.contenido) : borradores;
  const estadoDe = (c: Campana) => guardadas.data?.find(row => row.id === c.id)?.estado ?? estados[c.id] ?? 'borrador';
  return <section aria-label="Campañas" className="space-y-4 border-y py-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><h2 className="text-xl font-semibold">Campañas</h2>{config.data && <Badge variant="secondary">{config.data.envio_habilitado ? 'ENVÍO GENERAL HABILITADO' : 'ENVÍO GENERAL APAGADO'}</Badge>}</div><Button variant="outline" onClick={() => { setRevisionEditando(null); setDraft(nuevaCampana()); setResultado(null); setCarteraVisible(false); setError(''); }}><Plus className="mr-2 h-4 w-4"/>Nueva campaña</Button></div>
    <p className="text-sm text-muted-foreground">Campañas guardadas con historial administrativo. Use «Gestionar» para revisar la audiencia, aprobar, ejecutar, pausar o cancelar. Cada campaña envía la plantilla aprobada de WhatsApp solo a clientes con consentimiento acreditado para su número actual. El envío se inicia manualmente; no hay programación por fecha y hora.</p>
    <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3 text-sm"><div className="min-w-0 flex-1"><p className="font-medium">Límite de frecuencia entre campañas: {config.isLoading ? 'consultando…' : config.isError ? 'no se pudo consultar' : `${config.data?.frecuencia_dias} días`}</p><p className="text-xs text-muted-foreground">Un mismo cliente, contacto o número no recibe otra campaña si ya se le solicitó una dentro de ese plazo; queda excluido con ese motivo. Entre 1 y 365 días.</p></div><label className="text-sm">Nuevo límite (días)<Input className="w-28" inputMode="numeric" value={dias} onChange={e => setDias(e.target.value.replace(/\D/g, '').slice(0, 3))}/></label><Button variant="outline" size="sm" disabled={ocupado || !dias} onClick={guardarFrecuencia}>Guardar límite</Button>{avisoDias && <p role="status" className="w-full text-sm">{avisoDias}</p>}</div>
    {guardadas.isLoading && ALMACEN_CAMPANAS_HABILITADO && <p>Cargando campañas guardadas…</p>}
    {!guardadas.isLoading && !guardadas.isError && listado.length === 0 && !draft && <p className="text-sm text-muted-foreground">{ALMACEN_CAMPANAS_HABILITADO ? 'Sin campañas guardadas.' : 'Sin campañas en esta sesión.'}</p>}
    <div className="divide-y">{listado.map(c => <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p className="font-medium break-words">{c.nombre}</p><p className="text-xs text-muted-foreground">{c.desde} → {c.hasta} · {estadoDe(c)} · {c.promocion ? `${c.promocion.nombre} v${c.promocion.version}` : 'Sin promoción'}</p></div><div className="flex flex-wrap gap-2">{ALMACEN_CAMPANAS_HABILITADO && <Button size="sm" onClick={() => setGestionId(c.id)}>Gestionar</Button>}<Button disabled={ocupado || estadoDe(c) !== 'borrador'} variant="outline" size="sm" onClick={() => { setRevisionEditando(guardadas.data?.find(row => row.id === c.id)?.revision ?? null); setDraft(structuredClone(c)); setResultado(null); setCarteraVisible(false); setError(''); }}>Revisar borrador</Button><Button variant="outline" size="sm" onClick={() => setHistorialId(c.id)}>Ver historial</Button><Button disabled={ocupado} variant="outline" size="sm" onClick={() => { setRevisionEditando(null); setDraft(duplicarCampana(c)); setResultado(null); setCarteraVisible(false); setError(''); }}>Duplicar</Button><Button disabled={ocupado || estadoDe(c) !== 'borrador'} variant="ghost" size="sm" onClick={() => cambiarEstado(c, 'cancelada')}>Cancelar campaña</Button><Button disabled={ocupado || estadoDe(c) === 'archivada'} variant="ghost" size="sm" onClick={() => cambiarEstado(c, 'archivada')}>Archivar</Button></div></div>)}</div>
    {gestionId && guardadas.data?.find(r => r.id === gestionId) && (() => { const g = guardadas.data!.find(r => r.id === gestionId)!; return <CampanaCicloPanel key={`${g.id}:${g.revision}:${g.estado}`} campana={g} esAdmin={permitido} onCerrar={() => setGestionId(null)} onEditar={() => { setRevisionEditando(g.revision); setDraft(structuredClone(g.contenido)); setResultado(null); setCarteraVisible(false); setError(''); }}/>; })()}
    {historialId && <section aria-label="Historial de campaña" className="space-y-2 rounded-lg border p-3"><div className="flex flex-wrap items-center justify-between"><h3 className="font-semibold">Historial de campaña</h3><Button variant="ghost" onClick={() => setHistorialId(null)}>Cerrar historial</Button></div>{historial.isLoading && <p>Cargando cambios…</p>}{historial.isError && <p role="alert">No se pudieron consultar los cambios. No equivale a un historial vacío.</p>}{historial.data?.map(c => { const antes=c.antes as { revision?: number; estado?: string } | null; const despues=c.despues as { revision?: number; estado?: string }; return <details key={c.id} className="border-t pt-2 text-sm"><summary>{c.created_at} · Revisión {antes?.revision ?? 0} → {despues.revision} · {antes?.estado ?? 'creación'} → {despues.estado}</summary><p className="break-all">Usuario responsable: {c.user_id}</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify({ antes:c.antes,despues:c.despues },null,2)}</pre></details>; })}<p className="text-xs text-muted-foreground">Últimos 50 cambios; historial inmutable.</p></section>}
    {draft && <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">Nombre de campaña<Input maxLength={120} value={draft.nombre} onChange={e => actualizar({ nombre: e.target.value.toUpperCase() })}/></label>
        <label className="text-sm">Objetivo<Input maxLength={250} value={draft.objetivo} onChange={e => actualizar({ objetivo: e.target.value.toUpperCase() })}/></label>
        <label className="text-sm">Referencia interna de plantilla (no cambia el mensaje)<Input maxLength={120} value={draft.plantilla} onChange={e => actualizar({ plantilla: e.target.value.toUpperCase() })}/></label>
        <label className="text-sm">Desde<Input type="date" value={draft.desde} onChange={e => actualizar({ desde: e.target.value })}/></label>
        <label className="text-sm">Hasta<Input type="date" value={draft.hasta} onChange={e => actualizar({ hasta: e.target.value })}/></label>
        <label className="text-sm">Fecha tentativa de envío (referencia; no programa el envío)<Input type="datetime-local" value={draft.programacion} onChange={e => actualizar({ programacion: e.target.value })}/></label>
        <label className="text-sm sm:col-span-2">Descripción<Textarea maxLength={2000} value={draft.descripcion} onChange={e => actualizar({ descripcion: e.target.value.toUpperCase() })}/></label>
        <label className="text-sm">Promoción vinculada<select className="w-full rounded border border-input bg-background p-2" value={draft.promocion?.id ?? 'none'} onChange={e => actualizar({ promocion: promos.data?.find(p => p.id === e.target.value) ?? null })}><option value="none">Sin promoción</option>{promos.data?.map(p => <option key={p.id} value={p.id}>{p.nombre} · v{p.version} · {p.activo ? 'Activa' : 'Inactiva'}</option>)}</select></label>
      </div>
      {promos.isError && <p role="alert" className="text-sm text-destructive">No se pudieron consultar las promociones.</p>}
      {draft.promocion && <div className="border-l-2 border-primary pl-3 text-sm"><p>{draft.promocion.nombre} · v{draft.promocion.version} · {draft.promocion.descuento_valor}{draft.promocion.descuento_tipo === 'porcentaje' ? '%' : ' S/'} · {draft.promocion.vigencia_inicio ?? 'Sin inicio'} → {draft.promocion.vigencia_fin ?? 'Sin fin'}</p><p className="text-muted-foreground">La plantilla aprobada de WhatsApp no menciona esta promoción: el cliente no verá el descuento en el mensaje. El beneficio se aplica al registrar el contrato según las reglas de Promociones.</p></div>}
      <fieldset><legend className="mb-2 text-sm font-medium">Segmentos · sin selección = todos</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{SEGMENTOS.map(c => <label key={c} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.segmentos.includes(c)} onChange={e => actualizar({ segmentos: e.target.checked ? [...draft.segmentos, c] : draft.segmentos.filter(s => s !== c) })}/>{CATEGORIA_LABEL[c]}</label>)}</div></fieldset>
      <fieldset><legend className="mb-2 text-sm font-medium">Mes de cumpleaños · sin selección = todos</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{MESES.map((mes, i) => <label key={mes} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.meses.includes(i + 1)} onChange={e => actualizar({ meses: e.target.checked ? [...draft.meses, i + 1] : draft.meses.filter(m => m !== i + 1) })}/>{mes}</label>)}</div></fieldset>
      <label className="block text-sm">Nota interna del mensaje · no se envía<Textarea maxLength={4000} value={draft.mensaje} onChange={e => actualizar({ mensaje: e.target.value.toUpperCase() })}/></label>
      <div className="space-y-1 text-sm"><p className="font-medium">Mensaje que recibirá el cliente (plantilla aprobada de WhatsApp)</p><p className="whitespace-pre-line rounded-md border bg-muted/40 p-3">{TEXTO_PLANTILLA_APROBADO}</p></div>
      <div className="flex flex-wrap items-end gap-3"><label className="text-sm">Audiencia<select className="block rounded border border-input bg-background p-2" value={fuente} onChange={e => { setFuente(e.target.value as 'sintetica' | 'real'); setResultado(null); setCarteraVisible(false); }}><option value="real">Cartera real de clientes</option><option value="sintetica">Simulación con datos de ejemplo (no envía mensajes)</option></select></label><label className="text-sm">Fecha de evaluación (solo simulación)<Input disabled={fuente === 'real'} type="date" value={fecha} onChange={e => { setFecha(e.target.value); setResultado(null); }}/></label><Button variant="outline" onClick={previsualizar}><Eye className="mr-2 h-4 w-4"/>Previsualizar audiencia</Button></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {resultado && <div aria-label="Resultado de la simulación" className="space-y-3 border-t pt-3"><h3 className="font-semibold">Simulación con datos de ejemplo</h3><p className="text-sm text-muted-foreground">Son diez casos inventados para practicar la segmentación. No corresponden a clientes reales y no permiten enviar mensajes.</p><div className="grid grid-cols-3 gap-3">{[['Evaluados', resultado.seleccionados], ['Elegibles de ejemplo', resultado.elegibles], ['Excluidos', resultado.excluidos]].map(([label, count]) => <div key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold">{count}</p></div>)}</div><ul className="space-y-1 text-sm">{Object.entries(resultado.exclusiones).map(([m, n]) => <li key={m}>{MOTIVOS_CAMPANA[m] ?? m}: {n}</li>)}</ul><p className="text-xs text-muted-foreground">Un caso puede tener varios motivos de exclusión.</p><div className="max-h-60 overflow-auto divide-y">{resultado.resultados.map((r, i) => <div key={i} className="py-2 text-sm"><span className="font-medium">{r.etiqueta}</span> · {r.elegible ? 'Elegible de ejemplo' : r.motivos.map(m => MOTIVOS_CAMPANA[m]).join(' · ')}</div>)}</div></div>}
      {carteraVisible && <div aria-label="Resultado de cartera real" className="space-y-2 border-t pt-3"><h3 className="font-semibold">Cartera real</h3>{cartera.isLoading ? <p>Consultando cartera…</p> : cartera.isError ? <div role="alert"><p>No se pudo consultar la cartera. No equivale a cero clientes ni a ausencia de cumpleaños o consentimiento.</p><Button variant="outline" onClick={() => cartera.refetch()}>Reintentar consulta</Button></div> : resumen && <><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{[['Clientes activos', resumen.activos], ['Cumplen filtros comerciales', resumen.coinciden], ['Excluidos entre coincidencias', resumen.excluidos], ['Audiencia potencial', resumen.potenciales], ['Consentimiento acreditado (registro administrativo)', resumen.conConsentimiento], ['Sin consentimiento vigente verificable', resumen.sinConsentimiento], ['Con consentimiento válido hoy (se revalida al enviar)', resumen.habilitados]].map(([label, value]) => <div key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold">{value}</p></div>)}</div><h4 className="text-sm font-medium">Motivos de exclusión y bloqueo</h4><ul className="space-y-1 text-sm">{Object.entries(resumen.motivos).map(([motivo,count]) => <li key={motivo}>{MOTIVOS_CARTERA[motivo] ?? motivo}: {count}</li>)}</ul><p className="text-xs text-muted-foreground">Los motivos pueden coincidir. El consentimiento se cuenta entre potenciales y se revalida contra el número actual; cada destinatario se vuelve a comprobar justo antes de su envío.</p></>}<p className="text-sm text-muted-foreground">La audiencia potencial cumple los filtros V2 y de cumpleaños; no es una autorización de envío. Exclusiones: excluidos y pendientes de revisión que coinciden con los filtros. Sin meses seleccionados no se exige cumpleaños. Solo reciben la campaña los clientes con consentimiento promocional acreditado para su número actual, contacto vinculado en Kommo y sin BAJA.</p></div>}
      {carteraVisible && resumen && <div aria-label="Ejecución de campañas" className="space-y-2 border-t pt-3"><h3 className="font-semibold">Ejecución mediante Kommo</h3><p className="text-sm text-muted-foreground">Flujo: borrador → revisión y preparación de audiencia → aprobación → ejecución manual, con pausa y cancelación. Guarde el borrador y continúe en «Gestionar».</p><p className="text-xs text-muted-foreground">Una solicitud aceptada por Kommo no es una entrega: Kommo no informa entrega ni lectura por mensaje. No se atribuyen ventas a campañas sin correlación verificable.</p></div>}
      <div className="flex flex-wrap gap-2 border-t pt-3"><Button disabled={ocupado} onClick={guardar}><Save className="mr-2 h-4 w-4"/>{ALMACEN_CAMPANAS_HABILITADO ? 'Guardar borrador' : 'Conservar borrador en sesión'}</Button><Button variant="ghost" onClick={() => { setDraft(null); setResultado(null); setCarteraVisible(false); setError(''); }}><X className="mr-2 h-4 w-4"/>Cerrar</Button></div>
    </div>}
    {guardadas.isError && <div role="alert" className="text-destructive">No se pudieron recuperar las campañas. No equivale a una lista vacía.<Button variant="outline" onClick={() => guardadas.refetch()}>Reintentar campañas</Button></div>}
    {!draft && error && <p role="alert" className="text-destructive">{error}</p>}
    <p className="text-xs text-muted-foreground">Consentimiento: se registra por cliente en Clasificación de cartera → ficha del cliente → «Consentimiento comercial por WhatsApp». Ningún cliente recibe consentimiento automáticamente. No se presume a partir de contratos, cumpleaños ni conversaciones. La BAJA se registra en la misma ficha, en «Registrar solicitud de BAJA», cuando el cliente la solicita.</p>
    <p className="border-t pt-3 text-xs text-muted-foreground">Los resultados se consultan por campaña en «Gestionar».</p>
  </section>;
}