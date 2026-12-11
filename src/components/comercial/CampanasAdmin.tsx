import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import { audienciaSintetica } from '@/lib/comercial/campanasFixtures';

const SEGMENTOS = CATEGORIAS.filter(c => c !== 'excluido' && c !== 'pendiente_revision');
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
function nuevaCampana(): Campana {
  const hoy = hoyLima();
  return { id: crypto.randomUUID(), nombre: '', descripcion: '', objetivo: '', segmentos: [], meses: [], promocion: null, mensaje: '', plantilla: '', desde: hoy, hasta: hoy, programacion: '', estado: 'borrador' };
}

export default function CampanasAdmin() {
  const { isAdmin, loading } = useAuth();
  const permitido = puedeAdministrarCampanas(isAdmin, loading);
  const [draft, setDraft] = useState<Campana | null>(null);
  const [borradores, setBorradores] = useState<Campana[]>([]);
  const [fuente, setFuente] = useState<'sintetica' | 'real'>('sintetica');
  const [fecha, setFecha] = useState(hoyLima);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState<ReturnType<typeof simularAudiencia> | null>(null);
  const [carteraVisible, setCarteraVisible] = useState(false);
  const promos = useQuery({ queryKey: ['campanas-promociones'], enabled: permitido, queryFn: async () => {
    const { data, error: err } = await supabase.from('promociones').select('*').order('nombre');
    if (err) throw err; return (data ?? []) as Promocion[];
  } });
  const cartera = useQuery({ queryKey: ['campanas-cartera-conteo'], enabled: permitido && carteraVisible, queryFn: async () => {
    const { count, error: err } = await supabase.from('clientes').select('id', { count: 'exact', head: true }).eq('activo', true);
    if (err) throw err; return count ?? 0;
  } });
  if (!permitido) return null;
  function actualizar(patch: Partial<Campana>) { setDraft(c => c ? { ...c, ...patch } : null); setResultado(null); setCarteraVisible(false); setError(''); }
  function guardar() {
    if (!draft) return;
    const err = validarBorrador(draft); if (err) { setError(err); return; }
    setBorradores(rows => [...rows.filter(c => c.id !== draft.id), { ...draft, estado: 'borrador' }]);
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
  return <section aria-label="Campañas" className="space-y-4 border-y py-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><h2 className="text-xl font-semibold">Campañas</h2><Badge variant="secondary">BORRADOR · SIN ENVÍOS</Badge></div><Button variant="outline" onClick={() => { setDraft(nuevaCampana()); setResultado(null); setCarteraVisible(false); setError(''); }}><Plus className="mr-2 h-4 w-4"/>Nueva campaña</Button></div>
    <p className="text-sm text-muted-foreground">Los borradores de esta sesión no se guardan al salir. Envíos y programación real deshabilitados.</p>
    {borradores.length === 0 && !draft && <p className="text-sm text-muted-foreground">Sin campañas en esta sesión.</p>}
    <div className="divide-y">{borradores.map(c => <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p className="font-medium break-words">{c.nombre}</p><p className="text-xs text-muted-foreground">{c.desde} → {c.hasta} · Borrador · {c.promocion ? `${c.promocion.nombre} v${c.promocion.version}` : 'Sin promoción'}</p></div><Button variant="outline" size="sm" onClick={() => { setDraft(c); setResultado(null); setCarteraVisible(false); setError(''); }}>Revisar borrador</Button></div>)}</div>
    {draft && <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">Nombre de campaña<Input maxLength={120} value={draft.nombre} onChange={e => actualizar({ nombre: e.target.value.toUpperCase() })}/></label>
        <label className="text-sm">Objetivo<Input maxLength={250} value={draft.objetivo} onChange={e => actualizar({ objetivo: e.target.value.toUpperCase() })}/></label>
        <label className="text-sm">Plantilla de WhatsApp (referencia no verificada)<Input maxLength={120} value={draft.plantilla} onChange={e => actualizar({ plantilla: e.target.value.toUpperCase() })}/></label>
        <label className="text-sm">Desde<Input type="date" value={draft.desde} onChange={e => actualizar({ desde: e.target.value })}/></label>
        <label className="text-sm">Hasta<Input type="date" value={draft.hasta} onChange={e => actualizar({ hasta: e.target.value })}/></label>
        <label className="text-sm">Programación propuesta · Lima<Input type="datetime-local" value={draft.programacion} onChange={e => actualizar({ programacion: e.target.value })}/></label>
        <label className="text-sm sm:col-span-2">Descripción<Textarea maxLength={2000} value={draft.descripcion} onChange={e => actualizar({ descripcion: e.target.value.toUpperCase() })}/></label>
        <label className="text-sm">Promoción vinculada<select className="w-full rounded border border-input bg-background p-2" value={draft.promocion?.id ?? 'none'} onChange={e => actualizar({ promocion: promos.data?.find(p => p.id === e.target.value) ?? null })}><option value="none">Sin promoción</option>{promos.data?.map(p => <option key={p.id} value={p.id}>{p.nombre} · v{p.version} · {p.activo ? 'Activa' : 'Inactiva'}</option>)}</select></label>
      </div>
      {promos.isError && <p role="alert" className="text-sm text-destructive">No se pudieron consultar las promociones.</p>}
      {draft.promocion && <div className="border-l-2 border-primary pl-3 text-sm"><p>{draft.promocion.nombre} · v{draft.promocion.version} · {draft.promocion.descuento_valor}{draft.promocion.descuento_tipo === 'porcentaje' ? '%' : ' S/'} · {draft.promocion.vigencia_inicio ?? 'Sin inicio'} → {draft.promocion.vigencia_fin ?? 'Sin fin'}</p><p className="text-muted-foreground">Condiciones vinculadas para revisión. El descuento no está disponible para aplicación contractual y no debe anunciarse.</p></div>}
      <fieldset><legend className="mb-2 text-sm font-medium">Segmentos · sin selección = todos</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{SEGMENTOS.map(c => <label key={c} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.segmentos.includes(c)} onChange={e => actualizar({ segmentos: e.target.checked ? [...draft.segmentos, c] : draft.segmentos.filter(s => s !== c) })}/>{CATEGORIA_LABEL[c]}</label>)}</div></fieldset>
      <fieldset><legend className="mb-2 text-sm font-medium">Mes de cumpleaños · sin selección = todos</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{MESES.map((mes, i) => <label key={mes} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.meses.includes(i + 1)} onChange={e => actualizar({ meses: e.target.checked ? [...draft.meses, i + 1] : draft.meses.filter(m => m !== i + 1) })}/>{mes}</label>)}</div></fieldset>
      <label className="block text-sm">Mensaje propuesto · no se envía<Textarea maxLength={4000} value={draft.mensaje} onChange={e => actualizar({ mensaje: e.target.value.toUpperCase() })}/></label>
      <div className="flex flex-wrap items-end gap-3"><label className="text-sm">Audiencia<select className="block rounded border border-input bg-background p-2" value={fuente} onChange={e => { setFuente(e.target.value as 'sintetica' | 'real'); setResultado(null); setCarteraVisible(false); }}><option value="sintetica">QA sintético · 10 casos</option><option value="real">Cartera real · solo conteo</option></select></label><label className="text-sm">Fecha de evaluación<Input type="date" value={fecha} onChange={e => { setFecha(e.target.value); setResultado(null); }}/></label><Button variant="outline" onClick={previsualizar}><Eye className="mr-2 h-4 w-4"/>Previsualizar audiencia</Button></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {resultado && <div aria-label="Resultado de audiencia sintética" className="space-y-3 border-t pt-3"><h3 className="font-semibold">Audiencia sintética · no corresponde a clientes reales</h3><div className="grid grid-cols-3 gap-3">{[['Evaluados', resultado.seleccionados], ['Elegibles sintéticos', resultado.elegibles], ['Excluidos', resultado.excluidos]].map(([label, count]) => <div key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold">{count}</p></div>)}</div><ul className="space-y-1 text-sm">{Object.entries(resultado.exclusiones).map(([m, n]) => <li key={m}>{MOTIVOS_CAMPANA[m] ?? m}: {n}</li>)}</ul><p className="text-xs text-muted-foreground">Un caso puede tener varios motivos de exclusión.</p><div className="max-h-60 overflow-auto divide-y">{resultado.resultados.map((r, i) => <div key={i} className="py-2 text-sm"><span className="font-medium">{r.etiqueta}</span> · {r.elegible ? 'Elegible sintético' : r.motivos.map(m => MOTIVOS_CAMPANA[m]).join(' · ')}</div>)}</div></div>}
      {carteraVisible && <div aria-label="Resultado de cartera real" className="space-y-2 border-t pt-3"><h3 className="font-semibold">Cartera real · envío bloqueado</h3>{cartera.isLoading ? <p>Consultando cantidad…</p> : cartera.isError ? <p role="alert">No se pudo consultar la cartera.</p> : <p>{cartera.data} clientes activos · 0 destinatarios habilitados</p>}<p className="text-sm text-muted-foreground">No existe evidencia verificable de consentimiento promocional en la información disponible. No se calculó una audiencia real segmentada ni se verificaron identidades en Kommo.</p></div>}
      <div className="flex flex-wrap gap-2 border-t pt-3"><Button onClick={guardar}><Save className="mr-2 h-4 w-4"/>Conservar borrador en sesión</Button><Button variant="ghost" onClick={() => { setDraft(null); setResultado(null); setCarteraVisible(false); setError(''); }}><X className="mr-2 h-4 w-4"/>Cerrar</Button></div>
    </div>}
    <div className="flex flex-wrap gap-x-5 gap-y-2 border-t pt-3 text-xs text-muted-foreground"><span>Solicitudes aceptadas: 0</span><span>Entregas acreditadas: 0</span><span>Errores de envío: 0</span><span>Resultados inciertos: 0</span><span>Beneficios atribuibles: no verificable</span></div>
  </section>;
}