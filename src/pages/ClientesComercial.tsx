import { useEffect, useRef, useState } from 'react';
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Cliente = { id: string; nombre: string; activo: boolean; dni: string | null; telefono: string | null; email: string | null; direccion: string | null };
const CLIENTE_COLS = 'id,nombre,activo,dni,telefono,email,direccion';
const SIN = 'Sin registrar';
const fechaLima = (v?: string | null) => v ? new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(v)) : SIN;
function Dato({ label, value }: { label: string; value?: string | null }) { return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className={`break-words font-medium ${value ? '' : 'text-muted-foreground italic font-normal'}`}>{value || SIN}</dd></div>; }
function Indicador({ label, value, hint }: { label: string; value: string | number; hint?: string }) { return <div className="rounded-lg border bg-card p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-lg font-semibold">{value}</p>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>; }
type Contrato = { numero_contrato: string; created_at: string };
type Alquiler = { id: string; numero_contrato: string; estado: string };
type Fecha = Awaited<ReturnType<typeof consultarCumpleanos>>;
type Metrica = { contratos_validos: number; primera_operacion: string | null; ultima_operacion: string | null; dias_desde_ultima: number | null; frecuencia_anual: number; importe_contractual: string | null; importe_pagado: string; contratos_con_importe_incierto: number };
type Campo = 'nombre' | 'dni' | 'telefono';
const PAGE_SIZE = 25;

function Paginacion({ pagina, hayMas, alCambiar, disabled = false }: { pagina: number; hayMas: boolean; alCambiar: (value: number) => void; disabled?: boolean }) {
  return <div className="flex items-center gap-2"><Button type="button" variant="outline" disabled={disabled || pagina === 0} onClick={() => alCambiar(pagina - 1)}>Anterior</Button><span>Página {pagina + 1}</span><Button type="button" variant="outline" disabled={disabled || !hayMas} onClick={() => alCambiar(pagina + 1)}>Siguiente</Button></div>;
}

export default function ClientesComercial() {
  const [query, setQuery] = useState('');
  const [campo, setCampo] = useState<Campo>('nombre');
  const [filtro, setFiltro] = useState<{ campo: Campo; valor: string }>({ campo: 'nombre', valor: '' });
  const [estado, setEstado] = useState('todos');
  const [clientPage, setClientPage] = useState(0);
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
    void (async () => { try { const { data, error: err } = await request; if (!active) return; if (err) throw err; setClientes(((data ?? []) as Cliente[]).slice(0, PAGE_SIZE)); setMoreClients((data ?? []).length > PAGE_SIZE); } catch { if (active) setError('No se pudo consultar los clientes.'); } finally { if (active) setLoading(false); } })();
    return () => { active = false; };
  }, [filtro, estado, clientPage]);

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
    <Card><CardHeader><CardTitle>Clientes</CardTitle></CardHeader><CardContent className="space-y-3">
      <form onSubmit={e => { e.preventDefault(); if (!savingRef.current) { setClientPage(0); setFiltro({ campo, valor: query.trim() }); } }} className="flex flex-wrap gap-2">
        <label htmlFor="buscar-campo" className="sr-only">Buscar por</label><select id="buscar-campo" className="rounded border p-2" value={campo} disabled={saving} onChange={e => setCampo(e.target.value as Campo)}><option value="nombre">Nombre</option><option value="dni">{DOC_CLIENTE_LABEL}</option><option value="telefono">Teléfono</option></select>
        <label htmlFor="cliente-buscar" className="sr-only">Buscar cliente</label><Input id="cliente-buscar" value={query} disabled={saving} onChange={e => setQuery(e.target.value)} placeholder="Buscar cliente"/><Button type="submit" disabled={saving}>Buscar</Button>
      </form>
      <label htmlFor="cliente-estado">Estado</label><select id="cliente-estado" className="rounded border p-2" value={estado} disabled={saving} onChange={e => { setClientPage(0); setEstado(e.target.value); }}><option value="todos">Todos</option><option value="activos">Activos</option><option value="archivados">Archivados</option></select>
      {loading && <p>Cargando clientes…</p>}{error && <p role="alert">{error}</p>}{!loading && !error && clientes.length === 0 && <p>No se encontraron clientes.</p>}
      <div className="flex flex-wrap gap-2">{clientes.map(c => <Button key={c.id} disabled={saving} variant={selected?.id === c.id ? 'default' : 'outline'} onClick={() => selectCliente(c)}>{c.nombre}{c.activo ? '' : ' · archivado'}</Button>)}</div>
      <Paginacion pagina={clientPage} hayMas={moreClients} alCambiar={setClientPage} disabled={saving || loading}/>
    </CardContent></Card>
    {selected && <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0"><CardTitle>Ficha: {selected.nombre}</CardTitle><Button variant="outline" size="sm" disabled={saving} onClick={() => setGeneration(x => x + 1)}>Actualizar ficha</Button></CardHeader><CardContent className="space-y-6">
      <section className="space-y-3"><h2 className="font-semibold">Datos generales del cliente</h2>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Dato label="Nombre" value={selected.nombre}/><Dato label={DOC_CLIENTE_LABEL} value={selected.dni}/><Dato label="Teléfono" value={selected.telefono}/><Dato label="Correo electrónico" value={selected.email}/><Dato label="Dirección" value={selected.direccion}/>
          <div><dt className="text-xs text-muted-foreground">Estado</dt><dd><Badge variant={selected.activo ? 'default' : 'secondary'}>{selected.activo ? 'Activo' : 'Archivado'}</Badge></dd></div>
          <Dato label="Cumpleaños (DD/MM)" value={detailLoading ? 'Cargando…' : fecha ? `${String(fecha.dia).padStart(2, '0')}/${String(fecha.mes).padStart(2, '0')}` : null}/>
        </dl>
        {detailError && <p role="alert" className="text-sm text-destructive">{detailError}</p>}
        {!detailLoading && <div className="flex flex-wrap items-end gap-2"><div><label className="block text-xs text-muted-foreground" htmlFor="cumple-input">Registrar o cambiar cumpleaños</label><Input id="cumple-input" className="w-32" value={input} disabled={saving} onChange={e => setInput(e.target.value)} placeholder="DD/MM"/></div><Button onClick={save} disabled={saving || !!detailError}>{saving ? 'Guardando…' : 'Guardar cumpleaños'}</Button></div>}
      </section>
      <section className="space-y-3"><h2 className="font-semibold">Indicadores comerciales</h2>
        {detailLoading ? <p>Cargando indicadores…</p> : metricas ? <><div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Indicador label="Contratos registrados" value={metricas.contratos_validos} hint="Cantidad real"/>
          <Indicador label="Frecuencia anual estimada" value={metricas.frecuencia_anual} hint="Contratos por año (estimado)"/>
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
      <p className="text-sm text-muted-foreground">La clasificación y las promociones requieren reglas aprobadas.</p>
    </CardContent></Card>}
  </div></AppLayout>;
}
