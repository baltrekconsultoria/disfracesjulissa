import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { ALMACEN_CAMPANAS_HABILITADO, almacenCampanas } from '@/lib/comercial/campanasAlmacen';
import { AUTORIZACION_QA_HABILITADA, consultarAutorizacionesQA, registrarAutorizacionQA, revocarAutorizacionQA, type EstadoQA, type RegistroQA } from '@/lib/comercial/autorizacionQa';
import { fechaHoraLimaAIso, fmtFechaHoraLima } from '@/lib/comercial/fichaComercial';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

const ESTADO_QA: Record<EstadoQA, string> = { vigente: 'Vigente', vencida: 'Vencida', consumida: 'Consumida', revocada: 'Revocada' };
const QA_INICIAL: RegistroQA = { campana_id: '', campana_revision: 1, kommo_contact_id: 0, telefono: '', evidencia: '', otorgado_at: '', expira_at: '' };

/** Sección técnica de pruebas: fuera del flujo comercial, contraída y solo para administradores. */
export default function HerramientasQa({ clienteId }: { clienteId: string }) {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [qa, setQa] = useState<RegistroQA>(QA_INICIAL); const [contacto, setContacto] = useState('');
  const [otorgadoLocal, setOtorgadoLocal] = useState(''); const [expiraLocal, setExpiraLocal] = useState('');
  const [error, setError] = useState(''); const [mensaje, setMensaje] = useState(''); const [ocupado, setOcupado] = useState(false);
  const [motivo, setMotivo] = useState('');
  const activo = isAdmin && abierto;
  const campanas = useQuery({ queryKey: ['campanas-guardadas'], enabled: activo && ALMACEN_CAMPANAS_HABILITADO, queryFn: almacenCampanas.listar });
  const historial = useQuery({ queryKey: ['autorizaciones-qa-v5', clienteId], enabled: activo && AUTORIZACION_QA_HABILITADA, queryFn: () => consultarAutorizacionesQA(clienteId) });
  if (!isAdmin) return null;

  async function refrescar() {
    await Promise.all([qc.invalidateQueries({ queryKey: ['autorizaciones-qa-v5', clienteId] }), qc.invalidateQueries({ queryKey: ['campanas-cartera-v2'] }), qc.invalidateQueries({ queryKey: ['campana-indicadores'] })]);
  }
  async function guardar() {
    setOcupado(true); setError(''); setMensaje('');
    try {
      await registrarAutorizacionQA(clienteId, { ...qa, kommo_contact_id: Number(contacto) });
      await refrescar(); setMensaje('Autorización de prueba registrada por separado. No es consentimiento comercial y admite un único intento.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo registrar la autorización de prueba.'); }
    finally { setOcupado(false); }
  }
  async function revocar(id: string) {
    setOcupado(true); setError(''); setMensaje('');
    try { await revocarAutorizacionQA(id, motivo); await refrescar(); setMotivo(''); setMensaje('Autorización de prueba revocada.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo revocar la autorización de prueba.'); }
    finally { setOcupado(false); }
  }
  const bloqueo = !AUTORIZACION_QA_HABILITADA || ocupado || campanas.isLoading || campanas.isError;
  return <details className="rounded-lg border border-dashed p-3 text-sm" open={abierto} onToggle={e => setAbierto((e.currentTarget as HTMLDetailsElement).open)}>
    <summary className="cursor-pointer font-medium text-muted-foreground">Herramientas técnicas de pruebas (solo administradores)</summary>
    {abierto && <div className="mt-3 space-y-3" aria-label="Autorización exclusiva de QA">
      <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">Autorización exclusiva de QA</h2><Badge variant="outline">NO ES CONSENTIMIENTO COMERCIAL</Badge></div>
      <p className="text-muted-foreground">Uso exclusivo del equipo técnico para pruebas controladas. No forma parte de la operación comercial. Queda vinculada a cliente, contacto, teléfono, campaña y versión; dura como máximo 48 horas y permite un único intento. No autoriza comunicaciones comerciales.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">Campaña y versión<select disabled={bloqueo} className="block w-full rounded border bg-background p-2" value={qa.campana_id} onChange={e => { const c = campanas.data?.find(x => x.id === e.target.value); setQa(prev => ({ ...prev, campana_id: e.target.value, campana_revision: c?.revision ?? 1 })); }}>
          <option value="">Seleccione una campaña</option>{campanas.data?.filter(c => !['cancelada', 'finalizada', 'archivada'].includes(c.estado)).map(c => <option key={`${c.id}:${c.revision}`} value={c.id}>{c.contenido.nombre} · versión {c.revision} · {c.estado}</option>)}
        </select></label>
        <label>Contacto Kommo<Input disabled={bloqueo} inputMode="numeric" value={contacto} onChange={e => setContacto(e.target.value.replace(/\D/g, ''))} /></label>
        <label>Teléfono verificado<Input disabled={bloqueo} value={qa.telefono} onChange={e => setQa(prev => ({ ...prev, telefono: e.target.value }))} placeholder="+51999999999" /></label>
        <label className="sm:col-span-2">Evidencia de autorización<Input disabled={bloqueo} value={qa.evidencia} onChange={e => setQa(prev => ({ ...prev, evidencia: e.target.value }))} /></label>
        <label>Fecha y hora de otorgamiento (hora de Perú)<Input type="datetime-local" disabled={bloqueo} value={otorgadoLocal} onChange={e => { setOtorgadoLocal(e.target.value); setQa(prev => ({ ...prev, otorgado_at: fechaHoraLimaAIso(e.target.value) })); }} /></label>
        <label>Vencimiento · máximo 48 horas (hora de Perú)<Input type="datetime-local" disabled={bloqueo} value={expiraLocal} onChange={e => { setExpiraLocal(e.target.value); setQa(prev => ({ ...prev, expira_at: fechaHoraLimaAIso(e.target.value) })); }} /></label>
      </div>
      {campanas.isError && <p role="alert" className="text-destructive">No se pudieron consultar las campañas. No se puede vincular una autorización de prueba.</p>}
      <Button variant="outline" disabled={bloqueo || !qa.campana_id} onClick={guardar}>Registrar autorización exclusiva de QA</Button>
      {mensaje && <p role="status">{mensaje}</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <h3 className="border-t pt-3 font-medium">Historial de autorizaciones QA</h3>
      <label className="block">Motivo para revocar una autorización vigente<Input value={motivo} onChange={e => setMotivo(e.target.value)} disabled={ocupado} /></label>
      {historial.isLoading && <p>Cargando historial QA…</p>}
      {historial.isError && <p role="alert" className="text-destructive">No se pudo consultar el historial QA. No equivale a ausencia de autorizaciones.</p>}
      {historial.isSuccess && historial.data.length === 0 && <p>Sin autorizaciones QA registradas.</p>}
      {historial.data?.map(q => <div key={q.id} className="space-y-1 rounded border p-2"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{ESTADO_QA[q.estado_actual]}</Badge><span className="break-all">Campaña {q.campana_id} · versión {q.campana_revision}</span></div><p>Contacto {q.kommo_contact_id} · {q.telefono} · otorgada {fmtFechaHoraLima(q.otorgado_at)} · vence {fmtFechaHoraLima(q.expira_at)}</p><p className="break-words">Evidencia: {q.evidencia} · Responsable: {q.otorgado_por}</p>{q.consumido_at && <p>Consumida: {fmtFechaHoraLima(q.consumido_at)} · Resultado: {q.resultado ?? 'pendiente de conciliación'}</p>}{q.revocado_at && <p>Revocada: {fmtFechaHoraLima(q.revocado_at)} · {q.motivo_revocacion}</p>}<Button size="sm" variant="ghost" disabled={q.estado_actual !== 'vigente' || ocupado || motivo.trim().length < 5} onClick={() => revocar(q.id)}>Revocar autorización QA</Button></div>)}
    </div>}
  </details>;
}
