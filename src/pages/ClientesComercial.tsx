import { useEffect, useRef, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { consultarCumpleanos, guardarCumpleanos } from '@/lib/comercial/clienteComercial';
import { formatSoles } from '@/lib/comercial/moneda';

type Cliente = { id: string; nombre: string; activo: boolean };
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
    let request = supabase.from('clientes').select('id,nombre,activo').order('nombre').order('id').range(clientPage * PAGE_SIZE, clientPage * PAGE_SIZE + PAGE_SIZE);
    if (filtro.valor && filtro.campo === 'nombre') request = request.ilike('nombre', `%${filtro.valor.replace(/[%_\\]/g, '')}%`);
    else if (filtro.valor && filtro.campo === 'dni') request = request.eq('dni', filtro.valor);
    else if (filtro.valor && filtro.campo === 'telefono') request = request.eq('telefono', filtro.valor);
    if (estado !== 'todos') request = request.eq('activo', estado === 'activos');
    void (async () => { try { const { data, error: err } = await request; if (!active) return; if (err) throw err; setClientes((data ?? []).slice(0, PAGE_SIZE)); setMoreClients((data ?? []).length > PAGE_SIZE); } catch { if (active) setError('No se pudo consultar los clientes.'); } finally { if (active) setLoading(false); } })();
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
        <label htmlFor="buscar-campo" className="sr-only">Buscar por</label><select id="buscar-campo" className="rounded border p-2" value={campo} disabled={saving} onChange={e => setCampo(e.target.value as Campo)}><option value="nombre">Nombre</option><option value="dni">Documento exacto</option><option value="telefono">Teléfono exacto</option></select>
        <label htmlFor="cliente-buscar" className="sr-only">Buscar cliente</label><Input id="cliente-buscar" value={query} disabled={saving} onChange={e => setQuery(e.target.value)} placeholder="Buscar cliente"/><Button type="submit" disabled={saving}>Buscar</Button>
      </form>
      <label htmlFor="cliente-estado">Estado</label><select id="cliente-estado" className="rounded border p-2" value={estado} disabled={saving} onChange={e => { setClientPage(0); setEstado(e.target.value); }}><option value="todos">Todos</option><option value="activos">Activos</option><option value="archivados">Archivados</option></select>
      {loading && <p>Cargando clientes…</p>}{error && <p role="alert">{error}</p>}{!loading && !error && clientes.length === 0 && <p>No se encontraron clientes.</p>}
      <div className="flex flex-wrap gap-2">{clientes.map(c => <Button key={c.id} disabled={saving} variant={selected?.id === c.id ? 'default' : 'outline'} onClick={() => selectCliente(c)}>{c.nombre}{c.activo ? '' : ' · archivado'}</Button>)}</div>
      <Paginacion pagina={clientPage} hayMas={moreClients} alCambiar={setClientPage} disabled={saving || loading}/>
    </CardContent></Card>
    {selected && <Card><CardHeader><CardTitle>Ficha: {selected.nombre}</CardTitle></CardHeader><CardContent className="space-y-4">
      {detailLoading ? <p>Cargando ficha…</p> : <>
        {detailError && <p role="alert">{detailError}</p>}<Button variant="outline" disabled={saving} onClick={() => setGeneration(x => x + 1)}>Actualizar ficha</Button>
        <p>Cumpleaños: {fecha ? `${String(fecha.dia).padStart(2, '0')}/${String(fecha.mes).padStart(2, '0')}` : 'Sin registrar'}</p>
        <label className="block" htmlFor="cumple-input">Cumpleaños DD/MM</label><Input id="cumple-input" value={input} disabled={saving} onChange={e => setInput(e.target.value)} placeholder="DD/MM"/><Button onClick={save} disabled={saving || !!detailError}>{saving ? 'Guardando…' : 'Guardar cumpleaños'}</Button>
        {metricas && <section><h2 className="font-semibold">Métricas comerciales</h2><p>Contratos válidos: {metricas.contratos_validos} · Primera operación: {metricas.primera_operacion ?? '—'} · Última operación: {metricas.ultima_operacion ?? '—'}</p><p>Días desde la última: {metricas.dias_desde_ultima ?? '—'} · Frecuencia anual: {metricas.frecuencia_anual}</p><p>Importe contractual: {formatSoles(metricas.importe_contractual)} · Pagado: {formatSoles(metricas.importe_pagado)}</p>{metricas.contratos_con_importe_incierto > 0 && <p>Hay contratos con importes inconsistentes.</p>}</section>}
      </>}
      {historyLoading && <p>Cargando historial…</p>}{historyError && <p role="alert">{historyError}</p>}
      {!historyLoading && !historyError && <><section><h2 className="font-semibold">Historial de contratos</h2>{contratos.length === 0 ? <p>Sin contratos visibles.</p> : contratos.map(c => <p key={c.numero_contrato}>{c.numero_contrato} · {c.created_at.slice(0, 10)}</p>)}<Paginacion pagina={contractPage} hayMas={moreContracts} alCambiar={setContractPage} disabled={saving}/></section><section><h2 className="font-semibold">Alquileres</h2>{alquileres.length === 0 ? <p>Sin alquileres visibles.</p> : alquileres.map(a => <p key={a.id}>{a.numero_contrato} · {a.estado}</p>)}<Paginacion pagina={rentalPage} hayMas={moreRentals} alCambiar={setRentalPage} disabled={saving}/></section></>}
      <p className="text-sm text-muted-foreground">La clasificación y las promociones requieren reglas aprobadas.</p>
    </CardContent></Card>}
  </div></AppLayout>;
}
