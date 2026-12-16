import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { consultarCumpleanos, guardarCumpleanos } from '@/lib/comercial/clienteComercial';
import { formatSoles } from '@/lib/comercial/moneda';
import { normalizarDoc, DOC_CLIENTE_LABEL } from '@/lib/cliente';
import { variantesTelefonoBusqueda } from '@/lib/telefono';
import { fmtFechaCalendario } from '@/lib/fechas';
import { Badge } from '@/components/ui/badge';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CATEGORIAS, CATEGORIA_LABEL, MOTIVO_LABEL, ALERTA_LABEL, explicarCategoria, contarPorCategoria, fetchClasificacion, fetchMarcas, hoyLima, marcarCliente, type AccionMarca, type Categoria } from '@/lib/comercial/clasificacion';
import { Textarea } from '@/components/ui/textarea';
import PromocionesAdmin from '@/components/comercial/PromocionesAdmin';
import ConsentimientoPromocional from '@/components/comercial/ConsentimientoPromocional';
import CampanasAdmin from '@/components/comercial/CampanasAdmin';
import HerramientasQa from '@/components/comercial/HerramientasQa';
import { presentarFrecuencia } from '@/lib/comercial/fichaComercial';
import CumpleanosPendientes from '@/components/comercial/CumpleanosPendientes';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Cliente = { id: string; nombre: string; activo: boolean; dni: string | null; telefono: string | null; email: string | null; direccion: string | null };
const CLIENTE_COLS = 'id,nombre,activo,dni,telefono,email,direccion';
const SIN = 'Sin registrar';
const fechaLima = (v?: string | null) => v ? new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(v)) : SIN;
function Dato({ label, value }: { label: string; value?: string | null }) { return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className={`break-words font-medium ${value ? '' : 'text-muted-foreground italic font-normal'}`}>{value || SIN}</dd></div>; }
function Indicador({ label, value, hint }: { label: string; value: string | number; hint?: string }) { return <div className="rounded-lg border bg-card p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-lg font-semibold">{value}</p>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>; }
type Contrato = { numero_contrato: string; created_at: string };
type Alquiler = { id: string; numero_contrato: string; estado: string };
const ORIGEN_CUMPLE: Record<string, string> = { manual: 'Manual', whatsapp: 'Capturado mediante WhatsApp', corregido: 'Corregido por un administrador' };
type Fecha = Awaited<ReturnType<typeof consultarCumpleanos>>;
type Metrica = { contratos_validos: number; primera_operacion: string | null; ultima_operacion: string | null; dias_desde_ultima: number | null; frecuencia_anual: number; importe_contractual: string | null; importe_pagado: string; contratos_con_importe_incierto: number };
type Campo = 'nombre' | 'dni' | 'telefono';
const PAGE_SIZE = 25;

function Paginacion({ pagina, hayMas, alCambiar, disabled = false }: { pagina: number; hayMas: boolean; alCambiar: (value: number) => void; disabled?: boolean }) {
  return <div className="flex items-center gap-2"><Button type="button" variant="outline" disabled={disabled || pagina === 0} onClick={() => alCambiar(pagina - 1)}>Anterior</Button><span>Página {pagina + 1}</span><Button type="button" variant="outline" disabled={disabled || !hayMas} onClick={() => alCambiar(pagina + 1)}>Siguiente</Button></div>;
}

const ACCION_LABEL: Record<string, string> = { excluir: 'Excluido de la clasificación', revertir_exclusion: 'Exclusión revertida', confirmar_volumen: 'Volumen atípico confirmado', revertir_volumen: 'Confirmación de volumen revertida' };

export default function ClientesComercial() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = ['promociones', 'campanas', 'cumpleanos'].includes(params.get('pestana') ?? '') ? params.get('pestana')! : 'clasificacion';
  const clasifQ = useQuery({ queryKey: ['clasificacion-comercial'], queryFn: fetchClasificacion, staleTime: 60_000 });
  const clasifMap = new Map((clasifQ.data ?? []).map(r => [r.cliente_id, r]));
  const conteos = contarPorCategoria(clasifQ.data ?? []);
  const [categoria, setCategoria] = useState<Categoria | 'todas'>('todas');
  const [marcaMotivo, setMarcaMotivo] = useState('');
  const [marcaError, setMarcaError] = useState('');
  const [marcando, setMarcando] = useState(false);
  const [query, setQuery] = useState('');
  const [campo, setCampo] = useState<Campo>('nombre');
  const [filtro, setFiltro] = useState<{ campo: Campo; valor: string }>({ campo: 'nombre', valor: '' });
  const [estado, setEstado] = useState('todos');
  const [clientPage, setClientPage] = useState(0);
  const [clientesAbierto, setClientesAbierto] = useState(false);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [moreClients, setMoreClients] = useState(false);
  const [selected, setSelected] = useState<Cliente | null>(null);
  const selectedId = useRef<string | null>(null);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [fecha, setFecha] = useState<Fecha>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [contratos, setContratos] = useState<Contrato[]>([]);
  const [alquileres, setAlquileres] = useState<Alquiler[]>([]);
  const [contractPage, setContractPage] = useState(0);
  const [rentalPage, setRentalPage] = useState(0);
  const [moreContracts, setMoreContracts] = useState(false);
  const [moreRentals, setMoreRentals] = useState(false);
  const [metricas, setMetricas] = useState<Metrica | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setClientes([]); setMoreClients(false);
    let request = supabase.from('clientes').select(CLIENTE_COLS).order('nombre').order('id').range(clientPage * PAGE_SIZE, clientPage * PAGE_SIZE + PAGE_SIZE);
    if (filtro.valor && filtro.campo === 'nombre') request = request.ilike('nombre', `%${filtro.valor.replace(/[%_\\]/g, '')}%`);
    else if (filtro.valor && filtro.campo === 'dni') request = request.eq('dni', normalizarDoc(filtro.valor));
    else if (filtro.valor && filtro.campo === 'telefono') { const v = variantesTelefonoBusqueda(filtro.valor); request = request.in('telefono', v.length ? v : ['__sin_resultado__']); }
    if (estado !== 'todos') request = request.eq('activo', estado === 'activos');
    if (categoria !== 'todas') {
      if (!clasifQ.data) { setLoading(!clasifQ.isError); return () => { active = false; }; }
      const ids = clasifQ.data.filter(r => r.categoria === categoria).map(r => r.cliente_id);
      void (async () => { try {
        let rows: Cliente[];
        if (!filtro.valor) {
          const slice = ids.slice(clientPage * PAGE_SIZE, clientPage * PAGE_SIZE + PAGE_SIZE + 1);
          const { data, error: err } = slice.length ? await supabase.from('clientes').select(CLIENTE_COLS).in('id', slice).order('nombre').order('id') : { data: [], error: null };
          if (err) throw err; rows = (data ?? []) as Cliente[];
          if (!active) return; setClientes(rows.slice(0, PAGE_SIZE)); setMoreClients(ids.length > (clientPage + 1) * PAGE_SIZE);
        } else {
          const { data, error: err } = await request.range(0, 999);
          if (err) throw err; const set = new Set(ids); rows = ((data ?? []) as Cliente[]).filter(c => set.has(c.id));
          if (!active) return; setClientes(rows.slice(clientPage * PAGE_SIZE, clientPage * PAGE_SIZE + PAGE_SIZE)); setMoreClients(rows.length > (clientPage + 1) * PAGE_SIZE);
        }
      } catch { if (active) setError('No se pudo consultar los clientes.'); } finally { if (active) setLoading(false); } })();
      return () => { active = false; };
    }
    void (async () => { try { const { data, error: err } = await request; if (!active) return; if (err) throw err; setClientes(((data ?? []) as Cliente[]).slice(0, PAGE_SIZE)); setMoreClients((data ?? []).length > PAGE_SIZE); } catch { if (active) setError('No se pudo consultar los clientes.'); } finally { if (active) setLoading(false); } })();
    return () => { active = false; };
  }, [filtro, estado, clientPage, categoria, clasifQ.data]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    setDetailLoading(true); setDetailError(''); setFecha(null); setMetricas(null); setInput('');
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    void Promise.all([consultarCumpleanos(selected.id), supabase.rpc('metricas_comerciales_2a', { p_cliente: selected.id, p_fecha: today })]).then(([birthday, metrics]) => {
      if (!active) return;
      if (metrics.error) throw metrics.error;
      setFecha(birthday); setMetricas(metrics.data?.[0] ?? null);
    }).catch(() => { if (active) setDetailError('No se pudo cargar la ficha. Actualice e intente nuevamente.'); }).finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [selected, generation]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    setHistoryLoading(true); setHistoryError(''); setContratos([]); setAlquileres([]); setMoreContracts(false); setMoreRentals(false);
    const c = supabase.from('contratos').select('numero_contrato,created_at').eq('cliente_id', selected.id).order('created_at', { ascending: false }).order('numero_contrato').range(contractPage * PAGE_SIZE, contractPage * PAGE_SIZE + PAGE_SIZE);
    const a = supabase.from('alquileres').select('id,numero_contrato,estado').eq('cliente_id', selected.id).order('created_at', { ascending: false }).order('id').range(rentalPage * PAGE_SIZE, rentalPage * PAGE_SIZE + PAGE_SIZE);
    void Promise.all([c, a]).then(([contracts, rentals]) => { if (!active) return; if (contracts.error || rentals.error) throw contracts.error || rentals.error; setContratos((contracts.data ?? []).slice(0, PAGE_SIZE)); setAlquileres((rentals.data ?? []).slice(0, PAGE_SIZE)); setMoreContracts((contracts.data ?? []).length > PAGE_SIZE); setMoreRentals((rentals.data ?? []).length > PAGE_SIZE); }).catch(() => { if (active) setHistoryError('No se pudo cargar el historial.'); }).finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [selected, contractPage, rentalPage, generation]);

  function selectCliente(cliente: Cliente) {
    if (savingRef.current || selectedId.current === cliente.id) return;
    selectedId.current = cliente.id;
    setDetailLoading(true); setHistoryLoading(true); setFecha(null); setMetricas(null);
    setContratos([]); setAlquileres([]); setDetailError(''); setHistoryError('');
    setContractPage(0); setRentalPage(0); setSelected(cliente);
  }

  const marcasQ = useQuery({ queryKey: ['marcas-clasificacion', selected?.id], queryFn: () => fetchMarcas(selected!.id), enabled: !!selected });
  async function marcar(accion: AccionMarca) {
    if (!selected || marcando) return;
    setMarcando(true); setMarcaError('');
    try { await marcarCliente(selected.id, accion, marcaMotivo); setMarcaMotivo(''); await Promise.all([qc.invalidateQueries({ queryKey: ['clasificacion-comercial'] }), qc.invalidateQueries({ queryKey: ['marcas-clasificacion', selected.id] })]); }
    catch (e) { setMarcaError(e instanceof Error ? e.message : 'No se pudo registrar.'); }
    finally { setMarcando(false); }
  }
  const sel = selected ? clasifMap.get(selected.id) : undefined;

  async function save() {
    if (!selected || savingRef.current) return;
    const clienteId = selected.id;
    savingRef.current = true; setSaving(true); setDetailError('');
    try { await guardarCumpleanos(clienteId, input, fecha?.revision ?? null); if (selectedId.current === clienteId) setGeneration(x => x + 1); }
    catch (e) { if (selectedId.current === clienteId) setDetailError(e instanceof Error ? e.message : 'No se pudo guardar. Vuelva a consultar la ficha.'); }
    finally { savingRef.current = false; setSaving(false); }
  }

  return <AppLayout><div className="space-y-5">
    <header><h1 className="text-2xl font-semibold">Clientes y promociones</h1><p className="text-sm text-muted-foreground">Consulta comercial de clientes</p></header>
    <Tabs value={tab} onValueChange={value => setParams(prev => { const next = new URLSearchParams(prev); next.set('pestana', value); return next; }, { replace: true })}>
      <TabsList aria-label="Secciones comerciales" className="h-auto w-full justify-start overflow-x-auto">
        <TabsTrigger value="clasificacion">Clasificación de cartera</TabsTrigger>
        <TabsTrigger value="promociones">Promociones</TabsTrigger>
        <TabsTrigger value="campanas">Campañas</TabsTrigger>
        <TabsTrigger value="cumpleanos">Cumpleaños pendientes</TabsTrigger>
      </TabsList>
      <TabsContent value="clasificacion" forceMount className={`space-y-5 ${tab !== 'clasificacion' ? 'hidden' : ''}`}>
    <section aria-label="Clasificación de la cartera activa" className="space-y-2">
      <div className="flex items-baseline justify-between"><h2 className="font-semibold">Clasificación de la cartera activa</h2>{clasifQ.data && <span className="text-xs text-muted-foreground">{Object.values(conteos).reduce((a, b) => a + b, 0)} clientes activos · ventana de 12 meses</span>}</div>
      {clasifQ.isError && <p role="alert" className="text-sm text-destructive">No se pudo calcular la clasificación.</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {CATEGORIAS.map(c => <button key={c} type="button" aria-pressed={categoria === c} onClick={() => { setClientesAbierto(true); setClientPage(0); setCategoria(categoria === c ? 'todas' : c); }} className={`rounded-lg border p-3 text-left transition-colors ${categoria === c ? 'border-primary bg-primary/10' : 'bg-card hover:bg-muted'}`}><p className="text-xs text-muted-foreground">{CATEGORIA_LABEL[c]}</p><p className="text-xl font-semibold">{clasifQ.isLoading ? '…' : conteos[c]}</p></button>)}
      </div>
    </section>
    <Card><CardHeader><CardTitle>Clientes</CardTitle></CardHeader><CardContent className="space-y-3">
      <form onSubmit={e => { e.preventDefault(); if (!savingRef.current) { setClientesAbierto(true); setClientPage(0); setFiltro({ campo, valor: query.trim() }); } }} className="flex flex-wrap gap-2">
        <label htmlFor="buscar-campo" className="sr-only">Buscar por</label><select id="buscar-campo" className="rounded border p-2" value={campo} disabled={saving} onChange={e => setCampo(e.target.value as Campo)}><option value="nombre">Nombre</option><option value="dni">{DOC_CLIENTE_LABEL}</option><option value="telefono">Teléfono</option></select>
        <label htmlFor="cliente-buscar" className="sr-only">Buscar cliente</label><Input id="cliente-buscar" value={query} disabled={saving} onChange={e => setQuery(e.target.value)} placeholder="Buscar cliente"/><Button type="submit" disabled={saving}>Buscar</Button>
      </form>
      <label htmlFor="cliente-estado">Estado</label><select id="cliente-estado" className="rounded border p-2" value={estado} disabled={saving} onChange={e => { setClientesAbierto(true); setClientPage(0); setEstado(e.target.value); }}><option value="todos">Todos</option><option value="activos">Activos</option><option value="archivados">Archivados</option></select>
      <label htmlFor="cliente-categoria" className="ml-3">Clasificación</label><select id="cliente-categoria" className="rounded border p-2" value={categoria} disabled={saving} onChange={e => { setClientesAbierto(true); setClientPage(0); setCategoria(e.target.value as Categoria | 'todas'); }}><option value="todas">Todas</option>{CATEGORIAS.map(c => <option key={c} value={c}>{CATEGORIA_LABEL[c]}</option>)}</select>
      <Collapsible open={clientesAbierto} onOpenChange={setClientesAbierto}>
        <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-md border p-3 text-left text-sm font-semibold hover:bg-muted">
          <span className="flex-1">Lista de clientes</span>
          <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform ${clientesAbierto ? '' : '-rotate-90'}`} />
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-3 pt-3">
      {loading && <p>Cargando clientes…</p>}{error && <p role="alert">{error}</p>}{!loading && !error && clientes.length === 0 && <p>No se encontraron clientes.</p>}
      <div className="flex flex-wrap gap-2">{clientes.map(c => <Button key={c.id} disabled={saving} variant={selected?.id === c.id ? 'default' : 'outline'} onClick={() => selectCliente(c)}>{c.nombre}{c.activo ? '' : ' · archivado'}{clasifMap.get(c.id) && <Badge variant="secondary" className="ml-2">{CATEGORIA_LABEL[clasifMap.get(c.id)!.categoria]}</Badge>}</Button>)}</div>
      {categoria === 'pendiente_revision' && clientes.length > 0 && <ul className="space-y-1 text-sm">{clientes.map(c => <li key={c.id}><span className="font-medium">{c.nombre}:</span> {(clasifMap.get(c.id)?.motivos_revision ?? []).map(m => MOTIVO_LABEL[m] ?? m).join('; ')}</li>)}</ul>}
      <Paginacion pagina={clientPage} hayMas={moreClients} alCambiar={setClientPage} disabled={saving || loading}/>
        </CollapsibleContent>
      </Collapsible>
    </CardContent></Card>
    {selected && <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0"><CardTitle>Ficha: {selected.nombre}</CardTitle><Button variant="outline" size="sm" disabled={saving} onClick={() => setGeneration(x => x + 1)}>Actualizar ficha</Button></CardHeader><CardContent className="space-y-6">
      <section className="space-y-3"><h2 className="font-semibold">Datos generales del cliente</h2>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Dato label="Nombre" value={selected.nombre}/><Dato label={DOC_CLIENTE_LABEL} value={selected.dni}/><Dato label="Teléfono" value={selected.telefono}/><Dato label="Correo electrónico" value={selected.email}/><Dato label="Dirección" value={selected.direccion}/>
          <div><dt className="text-xs text-muted-foreground">Estado</dt><dd><Badge variant={selected.activo ? 'default' : 'secondary'}>{selected.activo ? 'Activo' : 'Archivado'}</Badge></dd></div>
          <Dato label="Cumpleaños (DD/MM)" value={detailLoading ? 'Cargando…' : fecha ? `${String(fecha.dia).padStart(2, '0')}/${String(fecha.mes).padStart(2, '0')}` : null}/>
          {fecha && <Dato label="Origen del cumpleaños" value={ORIGEN_CUMPLE[fecha.origen] ?? fecha.origen}/>}
        </dl>
        {detailError && <p role="alert" className="text-sm text-destructive">{detailError}</p>}
        {!detailLoading && <div className="flex flex-wrap items-end gap-2"><div><label className="block text-xs text-muted-foreground" htmlFor="cumple-input">Registrar o cambiar cumpleaños</label><Input id="cumple-input" className="w-32" value={input} disabled={saving} onChange={e => setInput(e.target.value)} placeholder="DD/MM"/></div><Button onClick={save} disabled={saving || !!detailError}>{saving ? 'Guardando…' : 'Guardar cumpleaños'}</Button></div>}
      </section>
      <ConsentimientoPromocional key={selected.id} clienteId={selected.id} telefonoActual={selected.telefono} />
      <section className="space-y-3"><h2 className="font-semibold">Clasificación comercial</h2>
        {!sel ? <p className="text-muted-foreground">{clasifQ.isLoading ? 'Calculando…' : 'Sin clasificación.'}</p> : <>
          <div className="flex flex-wrap items-center gap-3"><Badge className="text-sm">{CATEGORIA_LABEL[sel.categoria]}</Badge><span className="text-sm">{sel.contratos_12m} contrato(s) válido(s) en los últimos 12 meses</span></div>
          <p className="text-sm text-muted-foreground">{explicarCategoria(sel)}</p>
          {sel.alertas.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Alertas de calidad de datos">{sel.alertas.map(a => <Badge key={a} variant="outline" className="border-amber-500 text-amber-700">{ALERTA_LABEL[a] ?? a}</Badge>)}</div>}
          <div className="space-y-2 rounded-lg border p-3"><p className="text-sm font-medium">Gestión administrativa</p>
            <label htmlFor="marca-motivo" className="block text-xs text-muted-foreground">Motivo (obligatorio)</label>
            <Textarea id="marca-motivo" value={marcaMotivo} disabled={marcando} onChange={e => setMarcaMotivo(e.target.value)} rows={2} placeholder="Explique la decisión"/>
            {marcaError && <p role="alert" className="text-sm text-destructive">{marcaError}</p>}
            <div className="flex flex-wrap gap-2">
              {sel.categoria === 'excluido' ? <Button variant="outline" size="sm" disabled={marcando} onClick={() => marcar('revertir_exclusion')}>Revertir exclusión</Button> : <Button variant="outline" size="sm" disabled={marcando} onClick={() => marcar('excluir')}>Excluir de la clasificación</Button>}
              {sel.motivos_revision.includes('volumen_atipico') && <Button variant="outline" size="sm" disabled={marcando} onClick={() => marcar('confirmar_volumen')}>Confirmar cliente legítimo (volumen)</Button>}
              {sel.volumen_confirmado && <Button variant="outline" size="sm" disabled={marcando} onClick={() => marcar('revertir_volumen')}>Revertir confirmación de volumen</Button>}
            </div>
            <p className="text-xs text-muted-foreground">Confirmar el volumen no resuelve documentos repetidos ni inconsistencias de identidad. No modifica contratos.</p>
            {(marcasQ.data ?? []).length > 0 && <ul className="space-y-1 text-xs">{marcasQ.data!.map(m => <li key={m.id}>{fechaLima(m.created_at)} · {ACCION_LABEL[m.accion] ?? m.accion} · {m.motivo}</li>)}</ul>}
          </div>
        </>}
      </section>
      <section className="space-y-3"><h2 className="font-semibold">Indicadores comerciales</h2>
        {detailLoading ? <p>Cargando indicadores…</p> : metricas ? <><div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Indicador label="Contratos registrados" value={metricas.contratos_validos} hint="Cantidad real"/>
          {(() => { const f = presentarFrecuencia(metricas, hoyLima()); return <Indicador label="Frecuencia anual estimada" value={f.valor} hint={f.nota}/>; })()}
          <Indicador label="Primera operación" value={fmtFechaCalendario(metricas.primera_operacion, SIN)}/>
          <Indicador label="Última operación" value={fmtFechaCalendario(metricas.ultima_operacion, SIN)} hint={metricas.dias_desde_ultima != null ? `Hace ${metricas.dias_desde_ultima} días` : undefined}/>
          <Indicador label="Importe de contratos" value={formatSoles(metricas.importe_contractual)}/>
          <Indicador label="Importe pagado" value={formatSoles(metricas.importe_pagado)}/>
        </div>{metricas.contratos_con_importe_incierto > 0 && <p className="text-sm text-muted-foreground">Hay {metricas.contratos_con_importe_incierto} contrato(s) con importes inconsistentes.</p>}</> : <p className="text-muted-foreground">Sin indicadores.</p>}
      </section>
      <section className="space-y-3"><h2 className="font-semibold">Historial</h2>
        {historyLoading && <p>Cargando historial…</p>}{historyError && <p role="alert">{historyError}</p>}
        {!historyLoading && !historyError && <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2"><h3 className="text-sm font-medium">Contratos</h3>{contratos.length === 0 ? <p className="text-muted-foreground">Sin contratos visibles.</p> : <div className="overflow-x-auto rounded border"><Table><TableHeader><TableRow><TableHead>N° contrato</TableHead><TableHead>Fecha</TableHead></TableRow></TableHeader><TableBody>{contratos.map(c => <TableRow key={c.numero_contrato}><TableCell>{c.numero_contrato}</TableCell><TableCell>{fechaLima(c.created_at)}</TableCell></TableRow>)}</TableBody></Table></div>}<Paginacion pagina={contractPage} hayMas={moreContracts} alCambiar={setContractPage} disabled={saving}/></div>
          <div className="space-y-2"><h3 className="text-sm font-medium">Alquileres</h3>{alquileres.length === 0 ? <p className="text-muted-foreground">Sin alquileres visibles.</p> : <div className="overflow-x-auto rounded border"><Table><TableHeader><TableRow><TableHead>N° contrato</TableHead><TableHead>Estado</TableHead></TableRow></TableHeader><TableBody>{alquileres.map(a => <TableRow key={a.id}><TableCell>{a.numero_contrato}</TableCell><TableCell className="capitalize">{a.estado.replace(/_/g, ' ')}</TableCell></TableRow>)}</TableBody></Table></div>}<Paginacion pagina={rentalPage} hayMas={moreRentals} alCambiar={setRentalPage} disabled={saving}/></div>
        </div>}
      </section>
      <HerramientasQa key={selected.id} clienteId={selected.id} />
    </CardContent></Card>}
      </TabsContent>
      <TabsContent value="promociones" forceMount className={tab !== 'promociones' ? 'hidden' : ''}><PromocionesAdmin /></TabsContent>
      <TabsContent value="campanas" forceMount className={tab !== 'campanas' ? 'hidden' : ''}><CampanasAdmin /></TabsContent>
      <TabsContent value="cumpleanos" forceMount className={tab !== 'cumpleanos' ? 'hidden' : ''}><CumpleanosPendientes /></TabsContent>
    </Tabs>
  </div></AppLayout>;
}
