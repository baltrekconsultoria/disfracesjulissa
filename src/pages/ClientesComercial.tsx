import { useEffect, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { consultarCumpleanos, guardarCumpleanos } from '@/lib/comercial/clienteComercial';

type Cliente = { id: string; nombre: string; dni: string | null; activo: boolean };
type Contrato = { numero_contrato: string; created_at: string };
type Alquiler = { id: string; numero_contrato: string; estado: string };
type Fecha = Awaited<ReturnType<typeof consultarCumpleanos>>;
type Metrica = { contratos_validos: number; primera_operacion: string | null; ultima_operacion: string | null; dias_desde_ultima: number | null; frecuencia_anual: number; importe_contractual: number | null; importe_pagado: number; contratos_con_importe_incierto: number };

export default function ClientesComercial() {
  const [query,setQuery]=useState(''); const [submitted,setSubmitted]=useState(''); const [estado,setEstado]=useState('todos');
  const [clientes,setClientes]=useState<Cliente[]>([]); const [selected,setSelected]=useState<Cliente|null>(null);
  const [fecha,setFecha]=useState<Fecha>(null); const [input,setInput]=useState(''); const [loading,setLoading]=useState(false); const [detailLoading,setDetailLoading]=useState(false); const [saving,setSaving]=useState(false);
  const [error,setError]=useState(''); const [detailError,setDetailError]=useState('');
  const [contratos,setContratos]=useState<Contrato[]>([]); const [alquileres,setAlquileres]=useState<Alquiler[]>([]); const [metricas,setMetricas]=useState<Metrica|null>(null); const [generation,setGeneration]=useState(0);
  useEffect(()=>{ let active=true; setLoading(true); setError('');
    let request=supabase.from('clientes').select('id,nombre,dni,activo').order('nombre').limit(100);
    if(submitted) request=request.ilike('nombre',`%${submitted.replace(/[%_\\]/g,'')}%`);
    if(estado!=='todos') request=request.eq('activo',estado==='activos');
    void request.then(({data,error})=>{if(!active)return;if(error)setError(error.message);else setClientes(data??[])}).catch(()=>{if(active)setError('No se pudo consultar los clientes')}).finally(()=>{if(active)setLoading(false)});
    return ()=>{active=false};
  },[submitted,estado]);
  useEffect(()=>{if(!selected)return;let active=true;setDetailLoading(true);setDetailError('');setFecha(null);setContratos([]);setAlquileres([]);setMetricas(null);setInput('');
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    void Promise.all([consultarCumpleanos(selected.id),supabase.from('contratos').select('numero_contrato,created_at').eq('cliente_id',selected.id).order('created_at',{ascending:false}).limit(100),supabase.from('alquileres').select('id,numero_contrato,estado').eq('cliente_id',selected.id).order('created_at',{ascending:false}).limit(100),supabase.rpc('metricas_comerciales_2a',{p_cliente:selected.id,p_fecha:today})]).then(([birthday,c,a,m])=>{if(!active)return;if(c.error||a.error||m.error)throw c.error||a.error||m.error;setFecha(birthday);setContratos(c.data??[]);setAlquileres(a.data??[]);setMetricas(m.data?.[0]??null)}).catch(e=>{if(active)setDetailError(e instanceof Error?e.message:'No se pudo cargar la ficha')}).finally(()=>{if(active)setDetailLoading(false)});
    return ()=>{active=false};
  },[selected,generation]);
  async function save(){if(!selected)return;setSaving(true);setDetailError('');try{await guardarCumpleanos(selected.id,input,fecha?.revision??null);setGeneration(x=>x+1)}catch(e){setDetailError(e instanceof Error?e.message:'No se pudo guardar. Vuelva a consultar la ficha.')}finally{setSaving(false)}}
  return <AppLayout><div className="space-y-5"><header><h1 className="text-2xl font-semibold">Clientes y promociones</h1><p className="text-sm text-muted-foreground">Consulta comercial de clientes</p></header>
    <Card><CardHeader><CardTitle>Clientes</CardTitle></CardHeader><CardContent className="space-y-3"><form onSubmit={e=>{e.preventDefault();setSubmitted(query.trim())}} className="flex gap-2"><label htmlFor="cliente-buscar" className="sr-only">Buscar cliente por nombre</label><Input id="cliente-buscar" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar por nombre"/><Button type="submit">Buscar</Button></form><label htmlFor="cliente-estado">Estado</label><select id="cliente-estado" className="rounded border p-2" value={estado} onChange={e=>setEstado(e.target.value)}><option value="todos">Todos</option><option value="activos">Activos</option><option value="archivados">Archivados</option></select><p className="text-sm text-muted-foreground">Se muestran hasta 100 resultados; refine la búsqueda si es necesario.</p>{loading&&<p>Cargando clientes…</p>}{error&&<p role="alert">{error}</p>}{!loading&&!error&&clientes.length===0&&<p>No se encontraron clientes.</p>}<div className="flex flex-wrap gap-2">{clientes.map(c=><Button key={c.id} variant={selected?.id===c.id?'default':'outline'} onClick={()=>setSelected(c)}>{c.nombre}{c.activo?'':' · archivado'}</Button>)}</div></CardContent></Card>
    {selected&&<Card><CardHeader><CardTitle>Ficha: {selected.nombre}</CardTitle></CardHeader><CardContent className="space-y-3">{detailLoading?<p>Cargando ficha…</p>:<>{detailError&&<p role="alert">{detailError}</p>}<Button variant="outline" onClick={()=>setGeneration(x=>x+1)}>Actualizar ficha</Button><p>Cumpleaños: {fecha?`${String(fecha.dia).padStart(2,'0')}/${String(fecha.mes).padStart(2,'0')}`:'Sin registrar'}</p><label className="block" htmlFor="cumple-input">Cumpleaños DD/MM</label><Input id="cumple-input" value={input} onChange={e=>setInput(e.target.value)} placeholder="DD/MM"/><Button onClick={save} disabled={saving||!!detailError}>{saving?'Guardando…':'Guardar cumpleaños'}</Button>
      {metricas&&<section><h2 className="font-semibold">Métricas comerciales</h2><p>Contratos válidos: {metricas.contratos_validos} · Primera operación: {metricas.primera_operacion??'—'} · Última operación: {metricas.ultima_operacion??'—'}</p><p>Días desde la última: {metricas.dias_desde_ultima??'—'} · Frecuencia anual: {metricas.frecuencia_anual}</p><p>Importe contractual: {metricas.importe_contractual===null?'No disponible por importes inconsistentes':`S/ ${Number(metricas.importe_contractual).toFixed(2)}`} · Pagado: S/ {Number(metricas.importe_pagado).toFixed(2)}</p></section>}
      <section><h2 className="font-semibold">Historial de contratos</h2>{contratos.length===0?<p>Sin contratos visibles.</p>:contratos.map(c=><p key={c.numero_contrato}>{c.numero_contrato} · {c.created_at.slice(0,10)}</p>)}</section><section><h2 className="font-semibold">Alquileres</h2>{alquileres.length===0?<p>Sin alquileres visibles.</p>:alquileres.map(a=><p key={a.id}>{a.numero_contrato} · {a.estado}</p>)}</section><p className="text-sm text-muted-foreground">La clasificación y las promociones requieren reglas aprobadas.</p></>}</CardContent></Card>}
  </div></AppLayout>;
}
