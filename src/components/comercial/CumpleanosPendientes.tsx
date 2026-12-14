// Comercial V3 — pestaña operativa «Cumpleaños pendientes». Sin lanzamientos ni reenvíos:
// solo lectura de solicitudes y confirmación administrativa vía la acción existente `confirmar`.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { ESTADO_LABEL, contarIndicadores, enlaceLead, fechaDDMM, puedeConfirmar } from '@/lib/comercial/cumpleanosPendientes';

type Fila = { id: string; cliente_id: string; kommo_lead_id: number; numero_contrato: string | null; estado: string; origen: string | null; created_at: string; vence_at: string; respuesta_texto: string | null; respuesta_dia: number | null; respuesta_mes: number | null; cerrado_at: string | null; cliente: { nombre: string; dni: string | null } | null };
const fechaHora = (v?: string | null) => v ? new Date(v).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const ERROR_LABEL: Record<string, string> = {
  estado_cambiado: 'La solicitud cambió de estado. Actualiza la lista.', ya_registrado: 'El cliente ya tiene un cumpleaños registrado; no se sobrescribió.',
  no_autorizado: 'Solo un administrador puede confirmar fechas.', fecha_no_coincide: 'La respuesta en Kommo ya no coincide. No se guardó nada.',
};

async function cargar(): Promise<Fila[]> {
  const filas: Fila[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from('cumpleanos_solicitudes')
      .select('id,cliente_id,kommo_lead_id,numero_contrato,estado,origen,created_at,vence_at,respuesta_texto,respuesta_dia,respuesta_mes,cerrado_at,cliente:clientes!cumpleanos_solicitudes_cliente_id_fkey(nombre,dni)')
      .order('created_at', { ascending: false }).order('id').range(desde, desde + 999);
    if (error) throw error;
    filas.push(...((data ?? []) as unknown as Fila[]));
    if ((data ?? []).length < 1000) return filas;
  }
}

export default function CumpleanosPendientes() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const buscar = params.get("cumple_buscar") ?? '';
  const [confirmando, setConfirmando] = useState<Fila | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const solicitudesQ = useQuery({ queryKey: ['cumpleanos-pendientes'], queryFn: cargar, enabled: isAdmin });
  const filas = solicitudesQ.data ?? [];
  const clienteIds = useMemo(() => [...new Set(filas.map(f => f.cliente_id))], [filas]);
  const cumplesQ = useQuery({
    queryKey: ['cumpleanos-pendientes-registrados', clienteIds],
    enabled: isAdmin && clienteIds.length > 0,
    queryFn: async () => {
      const set = new Set<string>();
      for (let i = 0; i < clienteIds.length; i += 200) {
        const { data, error } = await supabase.from('cliente_cumpleanos').select('cliente_id').in('cliente_id', clienteIds.slice(i, i + 200));
        if (error) throw error;
        (data ?? []).forEach(r => set.add(r.cliente_id));
      }
      return set;
    },
  });
  const baseQ = useQuery({
    queryKey: ['kommo-enlace-panel'], enabled: isAdmin, staleTime: Infinity,
    queryFn: async () => { const { data } = await supabase.functions.invoke('kommo-enlace-panel', { body: {} }); return (data?.base as string | null) ?? null; },
  });

  const confirmar = useMutation({
    mutationFn: async (f: Fila) => {
      const { data, error } = await supabase.functions.invoke('kommo-cumpleanos-prueba', { body: { accion: 'confirmar', solicitud_id: f.id, dia: f.respuesta_dia, mes: f.respuesta_mes } });
      if (error) return error instanceof FunctionsHttpError ? await error.context.json().catch(() => ({ ok: false, code: 'error' })) : { ok: false, code: 'red' };
      return data;
    },
    onSuccess: (r) => {
      setAviso(r?.ok ? 'Cumpleaños confirmado y guardado como capturado por WhatsApp.' : (ERROR_LABEL[r?.code] ?? `No se pudo confirmar (${r?.code ?? 'error'}). No se guardó nada.`));
      qc.invalidateQueries({ queryKey: ['cumpleanos-pendientes'] });
      qc.invalidateQueries({ queryKey: ['cumpleanos-pendientes-registrados'] });
    },
    onSettled: () => setConfirmando(null),
  });

  if (!isAdmin) return <Card><CardContent className="p-6 text-sm text-muted-foreground">Solo los administradores pueden ver y confirmar los cumpleaños pendientes.</CardContent></Card>;

  const ind = contarIndicadores(filas);
  const q = buscar.trim().toUpperCase();
  const visibles = q ? filas.filter(f => (f.cliente?.nombre ?? '').toUpperCase().includes(q) || (f.cliente?.dni ?? '').toUpperCase().includes(q) || (f.numero_contrato ?? '').includes(q)) : filas;
  const porConfirmar = visibles.filter(f => f.estado === 'respuesta_candidata');
  const tieneCumple = (id: string) => cumplesQ.data?.has(id) ?? true;
  const leadCell = (f: Fila) => { const url = enlaceLead(baseQ.data, f.kommo_lead_id); return url ? <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary underline">Lead {f.kommo_lead_id}</a> : <>Lead {f.kommo_lead_id}</>; };

  return <div className="space-y-5">
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {([['Pendientes', ind.pendientes], ['Respuestas por confirmar', ind.candidatas], ['Confirmadas', ind.confirmadas], ['Omitidas', ind.omitidas], ['Vencidas', ind.vencidas]] as const).map(([l, v]) =>
        <div key={l} className="rounded-lg border bg-card p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="text-lg font-semibold">{solicitudesQ.isLoading ? '…' : v}</p></div>)}
    </div>
    <Input aria-label="Buscar en cumpleaños pendientes" placeholder="BUSCAR POR CLIENTE, DOCUMENTO O CONTRATO" value={buscar}
      onChange={e => setParams(prev => { const n = new URLSearchParams(prev); const v = e.target.value.toUpperCase(); if (v) n.set("cumple_buscar", v); else n.delete("cumple_buscar"); return n; }, { replace: true })} />
    {aviso && <p role="status" className="rounded-md border bg-muted p-3 text-sm">{aviso}</p>}
    {solicitudesQ.isError && <p className="text-sm text-destructive">No se pudieron cargar las solicitudes.</p>}

    <Card>
      <CardHeader><CardTitle className="text-base">Respuestas por confirmar</CardTitle></CardHeader>
      <CardContent>
        {porConfirmar.length === 0 ? <p className="text-sm text-muted-foreground">No hay respuestas por confirmar.</p> :
          <Table><TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead>Fecha recibida</TableHead><TableHead>Contrato</TableHead><TableHead>Kommo</TableHead><TableHead>Vence</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{porConfirmar.map(f => { const fecha = fechaDDMM(f.respuesta_dia, f.respuesta_mes); const ya = tieneCumple(f.cliente_id); return <TableRow key={f.id}>
              <TableCell><p className="font-medium">{f.cliente?.nombre ?? '—'}</p><p className="text-xs text-muted-foreground">{f.cliente?.dni}</p></TableCell>
              <TableCell><p className="font-semibold">{fecha ?? '—'}</p>{f.respuesta_texto && <p className="text-xs text-muted-foreground">Escribió: «{f.respuesta_texto}»</p>}</TableCell>
              <TableCell>{f.numero_contrato ?? '—'}</TableCell><TableCell>{leadCell(f)}</TableCell><TableCell>{fechaHora(f.vence_at)}</TableCell>
              <TableCell>{ya ? <span className="text-xs text-muted-foreground">Ya tiene cumpleaños registrado</span> :
                <Button size="sm" disabled={!puedeConfirmar(f, isAdmin, ya) || confirmar.isPending} onClick={() => { setAviso(null); setConfirmando(f); }}>Confirmar {fecha}</Button>}</TableCell>
            </TableRow>; })}</TableBody></Table>}
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle className="text-base">Historial de solicitudes</CardTitle></CardHeader>
      <CardContent>
        {visibles.length === 0 ? <p className="text-sm text-muted-foreground">Sin solicitudes.</p> :
          <Table><TableHeader><TableRow><TableHead>Creada</TableHead><TableHead>Cliente</TableHead><TableHead>Contrato</TableHead><TableHead>Kommo</TableHead><TableHead>Estado</TableHead><TableHead>Fecha recibida</TableHead><TableHead>Cierre</TableHead></TableRow></TableHeader>
            <TableBody>{visibles.map(f => <TableRow key={f.id}>
              <TableCell>{fechaHora(f.created_at)}</TableCell><TableCell>{f.cliente?.nombre ?? '—'}</TableCell><TableCell>{f.numero_contrato ?? '—'}</TableCell>
              <TableCell>{leadCell(f)}</TableCell><TableCell><Badge variant="secondary">{ESTADO_LABEL[f.estado] ?? f.estado}</Badge></TableCell>
              <TableCell>{fechaDDMM(f.respuesta_dia, f.respuesta_mes) ?? '—'}</TableCell><TableCell>{fechaHora(f.cerrado_at)}</TableCell>
            </TableRow>)}</TableBody></Table>}
      </CardContent>
    </Card>

    <AlertDialog open={!!confirmando} onOpenChange={o => { if (!o && !confirmar.isPending) setConfirmando(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>¿Confirmar el cumpleaños {confirmando && fechaDDMM(confirmando.respuesta_dia, confirmando.respuesta_mes)}?</AlertDialogTitle>
          <AlertDialogDescription>Se guardará para {confirmando?.cliente?.nombre} como capturado por WhatsApp. Antes se vuelve a comprobar la respuesta en Kommo; si ya tiene cumpleaños o la respuesta cambió, no se guarda nada.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={confirmar.isPending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction disabled={confirmar.isPending} onClick={e => { e.preventDefault(); if (confirmando) confirmar.mutate(confirmando); }}>{confirmar.isPending ? 'Confirmando…' : 'Confirmar'}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
