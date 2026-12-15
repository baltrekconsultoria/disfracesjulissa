import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from 'sonner';
import { TIPO_PROMO_LABEL, type TipoPromocion } from '@/lib/comercial/promociones';
import { CATEGORIAS, CATEGORIA_LABEL } from '@/lib/comercial/clasificacion';

const VACIO = { nombre: '', descripcion: '', tipo: 'cumpleanos' as TipoPromocion, descuento_tipo: 'porcentaje', descuento_valor: '10', segmentos: [] as string[], vigencia_inicio: '', vigencia_fin: '', limite_por_cliente: '1', periodo_limite: 'anio' };
const SEGMENTABLES = CATEGORIAS.filter(c => c !== 'pendiente_revision' && c !== 'excluido');

export default function PromocionesAdmin() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState(VACIO);
  const [guardando, setGuardando] = useState(false);
  const promosQ = useQuery({ queryKey: ['promociones'], queryFn: async () => { const { data, error } = await supabase.from('promociones').select('*').order('created_at', { ascending: false }); if (error) throw error; return data; } });
  const usosQ = useQuery({ queryKey: ['promocion-usos'], queryFn: async () => { const { data, error } = await supabase.from('promocion_usos').select('id,numero_contrato,importe_original,descuento,estado,created_at,promocion_version,clientes(nombre),promociones(nombre)').order('created_at', { ascending: false }).limit(50); if (error) throw error; return data as any[]; } });

  async function crear() {
    const valor = Number(form.descuento_valor);
    if (!form.nombre.trim() || !(valor > 0) || (form.descuento_tipo === 'porcentaje' && valor > 100)) { toast.error('Revise nombre y descuento'); return; }
    if (form.tipo === 'clasificacion' && !form.segmentos.length) { toast.error('Elija al menos un segmento'); return; }
    setGuardando(true);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from('promociones').insert({
      nombre: form.nombre.trim().toUpperCase(), descripcion: form.descripcion.trim().toUpperCase() || null, tipo: form.tipo,
      descuento_tipo: form.descuento_tipo, descuento_valor: valor, segmentos: form.segmentos,
      vigencia_inicio: form.vigencia_inicio || null, vigencia_fin: form.vigencia_fin || null,
      limite_por_cliente: Math.max(1, Number(form.limite_por_cliente) || 1), periodo_limite: form.periodo_limite,
      activo: false, created_by: u.user?.id ?? null,
    });
    setGuardando(false);
    if (error) { toast.error('No se pudo guardar la promoción'); return; }
    toast.success('Promoción creada (inactiva)'); setForm(VACIO); qc.invalidateQueries({ queryKey: ['promociones'] });
  }

  async function cambiarEstado(id: string, activo: boolean) {
    const { error } = await supabase.from('promociones').update({ activo }).eq('id', id);
    if (error) { toast.error('No se pudo cambiar el estado'); return; }
    qc.invalidateQueries({ queryKey: ['promociones'] });
  }

  const sel = 'rounded border p-2';
  return <Card><CardHeader><CardTitle>Promociones</CardTitle><p className="text-sm text-muted-foreground">Las promociones activas y vigentes se aplican al registrar el contrato cuando el cliente cumple sus condiciones.</p></CardHeader><CardContent className="space-y-4">
    {isAdmin && <div className="grid gap-2 md:grid-cols-3">
      <label className="text-sm">Nombre<Input value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} /></label>
      <label className="text-sm">Descripción<Input value={form.descripcion} onChange={e => setForm({ ...form, descripcion: e.target.value })} /></label>
      <label className="text-sm">Tipo<select className={`${sel} w-full`} value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value as TipoPromocion })}>{Object.entries(TIPO_PROMO_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="text-sm">Descuento<div className="flex gap-2"><select className={sel} value={form.descuento_tipo} onChange={e => setForm({ ...form, descuento_tipo: e.target.value })}><option value="porcentaje">%</option><option value="monto">S/</option></select><Input type="number" step="0.01" value={form.descuento_valor} onChange={e => setForm({ ...form, descuento_valor: e.target.value })} /></div></label>
      <label className="text-sm">Desde<Input type="date" value={form.vigencia_inicio} onChange={e => setForm({ ...form, vigencia_inicio: e.target.value })} /></label>
      <label className="text-sm">Hasta<Input type="date" value={form.vigencia_fin} onChange={e => setForm({ ...form, vigencia_fin: e.target.value })} /></label>
      <label className="text-sm">Usos por cliente<div className="flex gap-2"><Input type="number" min={1} value={form.limite_por_cliente} onChange={e => setForm({ ...form, limite_por_cliente: e.target.value })} /><select className={sel} value={form.periodo_limite} onChange={e => setForm({ ...form, periodo_limite: e.target.value })}><option value="anio">por año</option><option value="vigencia">en toda la vigencia</option></select></div></label>
      <fieldset className="text-sm md:col-span-2"><legend>Segmentos elegibles (vacío = todos)</legend><div className="flex flex-wrap gap-3">{SEGMENTABLES.map(c => <label key={c} className="flex items-center gap-1"><input type="checkbox" checked={form.segmentos.includes(c)} onChange={e => setForm({ ...form, segmentos: e.target.checked ? [...form.segmentos, c] : form.segmentos.filter(s => s !== c) })} />{CATEGORIA_LABEL[c]}</label>)}</div></fieldset>
      <div className="md:col-span-3"><Button onClick={crear} disabled={guardando}>Crear promoción (inactiva)</Button></div>
    </div>}
    <Table><TableHeader><TableRow><TableHead>Promoción</TableHead><TableHead>Tipo</TableHead><TableHead>Descuento</TableHead><TableHead>Vigencia</TableHead><TableHead>Límite</TableHead><TableHead>Versión</TableHead><TableHead>Estado</TableHead></TableRow></TableHeader><TableBody>
      {(promosQ.data ?? []).length === 0 && <TableRow><TableCell colSpan={7} className="text-muted-foreground">No hay promociones configuradas.</TableCell></TableRow>}
      {(promosQ.data ?? []).map(p => <TableRow key={p.id}><TableCell>{p.nombre}</TableCell><TableCell>{TIPO_PROMO_LABEL[p.tipo as TipoPromocion]}</TableCell><TableCell>{p.descuento_tipo === 'porcentaje' ? `${Number(p.descuento_valor)}%` : `S/ ${Number(p.descuento_valor).toFixed(2)}`}</TableCell><TableCell>{p.vigencia_inicio ?? '—'} → {p.vigencia_fin ?? '—'}</TableCell><TableCell>{p.limite_por_cliente} {p.periodo_limite === 'anio' ? 'por año' : 'en vigencia'}</TableCell><TableCell>v{p.version}</TableCell>
        <TableCell><Badge variant={p.activo ? 'default' : 'secondary'}>{p.activo ? 'Activa' : 'Inactiva'}</Badge>{isAdmin && <Button size="sm" variant="ghost" onClick={() => cambiarEstado(p.id, !p.activo)}>{p.activo ? 'Desactivar' : 'Activar'}</Button>}</TableCell></TableRow>)}
    </TableBody></Table>
    <h3 className="font-semibold">Beneficios utilizados</h3>
    <Table><TableHeader><TableRow><TableHead>Fecha</TableHead><TableHead>Cliente</TableHead><TableHead>Promoción</TableHead><TableHead>Contrato</TableHead><TableHead>Original</TableHead><TableHead>Descuento</TableHead><TableHead>Estado</TableHead></TableRow></TableHeader><TableBody>
      {(usosQ.data ?? []).length === 0 && <TableRow><TableCell colSpan={7} className="text-muted-foreground">Todavía no se ha utilizado ningún beneficio.</TableCell></TableRow>}
      {(usosQ.data ?? []).map(u => <TableRow key={u.id}><TableCell>{u.created_at.slice(0, 10)}</TableCell><TableCell>{u.clientes?.nombre}</TableCell><TableCell>{u.promociones?.nombre} v{u.promocion_version}</TableCell><TableCell>{u.numero_contrato ?? '—'}</TableCell><TableCell>S/ {Number(u.importe_original).toFixed(2)}</TableCell><TableCell>S/ {Number(u.descuento).toFixed(2)}</TableCell><TableCell>{u.estado}</TableCell></TableRow>)}
    </TableBody></Table>
  </CardContent></Card>;
}
