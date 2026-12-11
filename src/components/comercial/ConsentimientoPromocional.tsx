import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { ALMACEN_CAMPANAS_HABILITADO } from '@/lib/comercial/campanasAlmacen';
import { consultarConsentimientos, registrarConsentimiento, esAutorizacionQA, ORIGEN_QA, TEXTO_QA, type RegistroConsentimiento } from '@/lib/comercial/consentimientoPromocional';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
export default function ConsentimientoPromocional({ clienteId }: { clienteId: string }) {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const revisionInicial = useRef<number | null | undefined>(undefined);
  const [form,setForm] = useState<RegistroConsentimiento>({ estado:'otorgado',telefono:'',origen:'',evidencia:'',texto_version:'',ocurrido_at:'' });
  const [error,setError] = useState(''); const [mensaje,setMensaje] = useState(''); const [guardando,setGuardando] = useState(false);
  const historial = useQuery({ queryKey:['consentimientos-v5',clienteId],enabled:isAdmin && ALMACEN_CAMPANAS_HABILITADO,queryFn:() => consultarConsentimientos(clienteId) });
  function editar(patch: Partial<RegistroConsentimiento>) {
    if (revisionInicial.current === undefined) revisionInicial.current = historial.data?.[0]?.revision ?? null;
    setForm(prev => ({ ...prev,...patch })); setMensaje('');
  }
  if (!isAdmin) return null;
  async function guardar() {
    setGuardando(true); setError(''); setMensaje('');
    try { await registrarConsentimiento(clienteId,revisionInicial.current === undefined ? historial.data?.[0]?.revision ?? null : revisionInicial.current,form); await Promise.all([qc.invalidateQueries({ queryKey:['consentimientos-v5',clienteId] }),qc.invalidateQueries({ queryKey:['campanas-cartera-v2'] })]); revisionInicial.current = undefined; setMensaje('Registro guardado con historial. No habilita envíos.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo registrar.'); }
    finally { setGuardando(false); }
  }
  return <section aria-label="Consentimiento promocional" className="space-y-3 rounded-lg border p-3">
    <h2 className="font-semibold">Consentimiento promocional</h2>
    <p className="text-sm text-muted-foreground">{ALMACEN_CAMPANAS_HABILITADO ? 'Registro individual con evidencia e historial de revocación.' : 'Preparado · almacenamiento pendiente de autorización. Este formulario no registra ni concede consentimiento.'} Contratos, cumpleaños y conversaciones previas no son autorización promocional.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Acción de consentimiento<select disabled={historial.isLoading || guardando || historial.isError} className="block w-full rounded border bg-background p-2" value={form.estado} onChange={e => editar({ estado:e.target.value as RegistroConsentimiento['estado'] })}><option value="otorgado">Registrar otorgamiento acreditado</option><option value="revocado">Registrar revocación</option></select></label>
      <label className="text-sm">Teléfono autorizado<Input disabled={historial.isLoading || guardando || historial.isError} value={form.telefono} onChange={e => editar({ telefono:e.target.value })} placeholder="Formato internacional"/></label>
      <label className="text-sm">Origen del consentimiento<Input disabled={historial.isLoading || guardando || historial.isError} value={form.origen} onChange={e => editar({ origen:e.target.value.toUpperCase() })}/></label>
      <label className="text-sm">Referencia de evidencia verificable<Input disabled={historial.isLoading || guardando || historial.isError} value={form.evidencia} onChange={e => editar({ evidencia:e.target.value })}/></label>
      <label className="text-sm">Versión del texto autorizado<Input disabled={historial.isLoading || guardando || historial.isError} value={form.texto_version} onChange={e => editar({ texto_version:e.target.value.toUpperCase() })}/></label>
      <label className="text-sm">Fecha y hora con zona (ISO 8601)<Input disabled={historial.isLoading || guardando || historial.isError} value={form.ocurrido_at} onChange={e => editar({ ocurrido_at:e.target.value })} placeholder="AAAA-MM-DDTHH:mm:ss-05:00"/></label>
    </div>
    <div className="space-y-1 rounded border border-dashed p-2 text-sm"><Button type="button" variant="outline" size="sm" disabled={guardando || historial.isLoading || historial.isError} onClick={() => editar({ estado:'otorgado', origen:ORIGEN_QA, texto_version:TEXTO_QA })}>Preparar autorización limitada a una prueba</Button><p className="text-xs text-muted-foreground">Identifica el registro como autorización de prueba única. No es un consentimiento comercial: debe revocarse al terminar la prueba, y solo el contacto QA autorizado puede recibir el envío controlado.</p></div>
    <Button disabled={!ALMACEN_CAMPANAS_HABILITADO || guardando || historial.isLoading || historial.isError} onClick={guardar}>Registrar consentimiento con evidencia</Button>
    {mensaje && <p role="status" className="text-sm">{mensaje}</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {historial.isError && <p role="alert" className="text-destructive">No se pudo consultar el historial. No equivale a ausencia de consentimiento.</p>}
    {historial.isLoading && <p>Cargando historial de consentimiento…</p>}
    {!historial.isLoading && !historial.isError && historial.data?.length === 0 && <p className="text-sm">Sin consentimiento promocional registrado.</p>}
    {historial.data?.map(c => <div key={c.id} className="space-y-1 border-t pt-2 text-sm"><p>Revisión {c.revision} · {c.estado} · {c.ocurrido_at} · {c.origen}{esAutorizacionQA(c) && ' · SOLO PRUEBA, NO CONSENTIMIENTO COMERCIAL'}</p><p className="break-words">Evidencia: {c.evidencia} · Texto: {c.texto_version}</p><p className="break-all">Usuario responsable: {c.registrado_por} · Registrado: {c.created_at}</p></div>)}
    <p className="text-xs text-muted-foreground">Registrar evidencia no acredita identidad en Kommo ni habilita envíos. La revocación prevalece. Un número compartido por varias fichas nunca recibe envíos. Las respuestas BAJA en Kommo se revisan y se registran aquí como revocación; no hay revocación automática.</p>
  </section>;
}
