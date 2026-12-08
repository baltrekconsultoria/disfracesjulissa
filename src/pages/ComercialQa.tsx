import { useMemo, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { parseCumpleanos } from '@/lib/comercial/cumpleanos';

type Cliente = { id:string; nombre:string; segmento:string; cumpleanos:string; consentimiento:boolean; contratos:number; facturado:number; pagado:number };
const fixtures: Cliente[] = [
  {id:'qa-1',nombre:'Cliente ficticio Alba',segmento:'Frecuente',cumpleanos:'12/02',consentimiento:false,contratos:2,facturado:240,pagado:120},
  {id:'qa-2',nombre:'Cliente ficticio Bruno',segmento:'Nuevo',cumpleanos:'',consentimiento:false,contratos:0,facturado:0,pagado:0},
];
/** No network adapter, no localStorage, and no real customer records. */
export default function ComercialQa() {
  const [clientes,setClientes]=useState<Cliente[]>(()=>fixtures.map(x=>({...x})));
  const [busqueda,setBusqueda]=useState(''); const [segmento,setSegmento]=useState('Todos');
  const [selected,setSelected]=useState('qa-1'); const [fecha,setFecha]=useState(''); const [error,setError]=useState('');
  const filtrados=useMemo(()=>clientes.filter(c=>c.nombre.toLowerCase().includes(busqueda.toLowerCase())&&(segmento==='Todos'||c.segmento===segmento)),[clientes,busqueda,segmento]);
  const actual=clientes.find(c=>c.id===selected);
  function guardar() { const valor=parseCumpleanos(fecha); if(!valor){setError('Ingrese una fecha válida DD/MM');return;} setClientes(prev=>prev.map(c=>c.id===selected?{...c,cumpleanos:valor.texto}:c));setError('');setFecha(''); }
  return <AppLayout><div className="space-y-5">
    <header><h1 className="text-2xl font-semibold">Clientes y promociones</h1><p className="text-sm text-muted-foreground">Prototipo QA · datos ficticios · cambios sólo en esta pantalla</p></header>
    <div className="grid gap-4 lg:grid-cols-2"><Card><CardHeader><CardTitle>Clientes</CardTitle></CardHeader><CardContent className="space-y-3">
      <label className="block text-sm" htmlFor="buscar-qa">Buscar cliente</label><Input id="buscar-qa" value={busqueda} onChange={e=>setBusqueda(e.target.value)} />
      <label className="block text-sm" htmlFor="segmento-qa">Segmento</label><select id="segmento-qa" className="w-full rounded border p-2" value={segmento} onChange={e=>setSegmento(e.target.value)}><option>Todos</option><option>Frecuente</option><option>Nuevo</option></select>
      {filtrados.length===0&&<p>No hay clientes ficticios para esos filtros.</p>}{filtrados.map(c=><Button variant={selected===c.id?'default':'outline'} className="w-full justify-start" key={c.id} onClick={()=>{setSelected(c.id);setError('');setFecha('')}}>{c.nombre} · {c.segmento}</Button>)}
    </CardContent></Card><Card><CardHeader><CardTitle>Ficha individual</CardTitle></CardHeader><CardContent className="space-y-3">{actual&&<>
      <h2 className="font-medium">{actual.nombre}</h2><p>Segmento de ejemplo: {actual.segmento}</p><p>Cumpleaños: {actual.cumpleanos||'Sin registrar'}</p>
      <label htmlFor="cumple-qa" className="block text-sm">Cumpleaños DD/MM</label><Input id="cumple-qa" placeholder="DD/MM" value={fecha} onChange={e=>setFecha(e.target.value)} />{error&&<p role="alert">{error}</p>}<Button onClick={guardar}>Guardar cumpleaños simulado</Button>
      <p>Consentimiento simulado: {actual.consentimiento?'Aceptado':'No aceptado'}</p><Button variant="outline" onClick={()=>setClientes(prev=>prev.map(c=>c.id===selected?{...c,consentimiento:!c.consentimiento}:c))}>{actual.consentimiento?'Revocar':'Registrar aceptación'} simulada</Button>
    </>}</CardContent></Card></div>
    {actual&&<Card><CardHeader><CardTitle>Historial y métricas</CardTitle></CardHeader><CardContent className="space-y-2"><p>Contratos: {actual.contratos} · Facturación contractual: S/ {actual.facturado.toFixed(2)} · Pagado: S/ {actual.pagado.toFixed(2)}</p><p>{actual.contratos?'Contrato QA-001 · total S/ 120.00 · pago S/ 60.00':'Sin contratos ficticios'}</p></CardContent></Card>}
    <Card><CardHeader><CardTitle>Promociones · vista preliminar</CardTitle></CardHeader><CardContent><p>Ejemplo QA: 10% en el mes de cumpleaños, una vez al año. No se aplica ni representa una regla aprobada.</p></CardContent></Card>
  </div></AppLayout>;
}
