import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { ALMACEN_CAMPANAS_HABILITADO } from '@/lib/comercial/campanasAlmacen';
import { consultarConsentimientos, registrarConsentimiento, type RegistroConsentimiento } from '@/lib/comercial/consentimientoPromocional';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
export default function ConsentimientoPromocional({ clienteId }: { clienteId: string }) {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const [form,setForm] = useState<RegistroConsentimiento>({ estado:'otorgado',telefono:'',origen:'',evidencia:'',texto_version:'',ocurrido_at:'' });
  const [error,setError] = useState(''); const [guardando,setGuardando] = useState(false);
  const historial = useQuery({ queryKey:['consentimientos-v5',clienteId],enabled:isAdmin && ALMACEN_CAMPANAS_HABILITADO,queryFn:() => consultarConsentimientos(clienteId) });
  if (!isAdmin) return null;
  async function guardar() {
    setGuardando(true); setError('');
    try { await registrarConsentimiento(clienteId,historial.data?.[0]?.revision ?? null,form); await qc.invalidateQueries({ queryKey:['consentimientos-v5',clienteId] }); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo registrar.'); }
    finally { setGuardando(false); }
  }
  return <section aria-label="Consentimiento promocional" className="space-y-3 rounded-lg border p-3">
    <h2 className="font-semibold">Consentimiento promocional</h2>
    <p className="text-sm text-muted-foreground">{ALMACEN_CAMPANAS_HABILITADO ? 'Registro individual con evidencia e historial de revocación.' : 'Preparado · almacenamiento pendiente de autorización. Este formulario no registra ni concede consentimiento.'} Contratos, cumpleaños y conversaciones previas no son autorización promocional.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Acción de consentimiento<select className="block w-full rounded border bg-background p-2" value={form.estado} onChange={e => setForm({ ...form,estado:e.target.value as RegistroConsentimiento['estado'] })}><option value="otorgado">Registrar otorgamiento acreditado</option><option value="revocado">Registrar revocación</option></select></label>
      <label className="text-sm">Teléfono autorizado<Input value={form.telefono} onChange={e => setForm({ ...form,telefono:e.target.value })} placeholder="Formato internacional"/></label>
      <label className="text-sm">Origen del consentimiento<Input value={form.origen} onChange={e => setForm({ ...form,origen:e.target.value.toUpperCase() })}/></label>
      <label className="text-sm">Referencia de evidencia verificable<Input value={form.evidencia} onChange={e => setForm({ ...form,evidencia:e.target.value })}/></label>
      <label className="text-sm">Versión del texto autorizado<Input value={form.texto_version} onChange={e => setForm({ ...form,texto_version:e.target.value.toUpperCase() })}/></label>
      <label className="text-sm">Fecha y hora con zona (ISO 8601)<Input value={form.ocurrido_at} onChange={e => setForm({ ...form,ocurrido_at:e.target.value })} placeholder="AAAA-MM-DDTHH:mm:ss-05:00"/></label>
    </div>
    <Button disabled={!ALMACEN_CAMPANAS_HABILITADO || guardando || historial.isLoading || historial.isError} onClick={guardar}>Registrar consentimiento con evidencia</Button>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {historial.isError && <p role="alert" className="text-destructive">No se pudo consultar el historial. No equivale a ausencia de consentimiento.</p>}
    {historial.data?.map(c => <p key={c.id} className="text-sm">Revisión {c.revision} · {c.estado} · {c.ocurrido_at} · {c.origen}</p>)}
    <p className="text-xs text-muted-foreground">Registrar evidencia no acredita identidad en Kommo ni habilita envíos. La revocación prevalece.</p>
  </section>;
}
