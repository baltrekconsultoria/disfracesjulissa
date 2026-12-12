import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { ALMACEN_CAMPANAS_HABILITADO, almacenCampanas } from '@/lib/comercial/campanasAlmacen';
import { consultarConsentimientos, registrarConsentimiento, type RegistroConsentimiento } from '@/lib/comercial/consentimientoPromocional';
import { AUTORIZACION_QA_HABILITADA, consultarAutorizacionesQA, registrarAutorizacionQA, registrarBajaAdministrativa, revocarAutorizacionQA, type EstadoQA, type RegistroQA, type RegistroBaja } from '@/lib/comercial/autorizacionQa';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

const ESTADO_QA: Record<EstadoQA, string> = { vigente: 'Vigente', vencida: 'Vencida', consumida: 'Consumida', revocada: 'Revocada' };
const QA_INICIAL: RegistroQA = { campana_id: '', campana_revision: 1, kommo_contact_id: 0, telefono: '', evidencia: '', otorgado_at: '', expira_at: '' };
const BAJA_INICIAL: RegistroBaja = { mensaje_id: '', telefono: '', kommo_contact_id: null, recibido_at: '', evidencia: '' };

export default function ConsentimientoPromocional({ clienteId }: { clienteId: string }) {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const revisionInicial = useRef<number | null | undefined>(undefined);
  const [form, setForm] = useState<RegistroConsentimiento>({ estado: 'otorgado', telefono: '', origen: '', evidencia: '', texto_version: '', ocurrido_at: '' });
  const [error, setError] = useState(''); const [mensaje, setMensaje] = useState(''); const [guardando, setGuardando] = useState(false);
  const [qa, setQa] = useState<RegistroQA>(QA_INICIAL); const [qaContacto, setQaContacto] = useState('');
  const [qaError, setQaError] = useState(''); const [qaMensaje, setQaMensaje] = useState(''); const [qaOcupado, setQaOcupado] = useState(false);
  const [motivoRevocacion, setMotivoRevocacion] = useState('');
  const [baja, setBaja] = useState<RegistroBaja>(BAJA_INICIAL); const [bajaContacto, setBajaContacto] = useState('');
  const [bajaError, setBajaError] = useState(''); const [bajaMensaje, setBajaMensaje] = useState(''); const [bajaOcupado, setBajaOcupado] = useState(false);

  const historial = useQuery({ queryKey: ['consentimientos-v5', clienteId], enabled: isAdmin && ALMACEN_CAMPANAS_HABILITADO, queryFn: () => consultarConsentimientos(clienteId) });
  const campanas = useQuery({ queryKey: ['campanas-guardadas'], enabled: isAdmin && ALMACEN_CAMPANAS_HABILITADO, queryFn: almacenCampanas.listar });
  const historialQA = useQuery({ queryKey: ['autorizaciones-qa-v5', clienteId], enabled: isAdmin && AUTORIZACION_QA_HABILITADA, queryFn: () => consultarAutorizacionesQA(clienteId) });

  function editar(patch: Partial<RegistroConsentimiento>) {
    if (revisionInicial.current === undefined) revisionInicial.current = historial.data?.[0]?.revision ?? null;
    setForm(prev => ({ ...prev, ...patch })); setMensaje('');
  }
  async function refrescarComercial() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['consentimientos-v5', clienteId] }),
      qc.invalidateQueries({ queryKey: ['autorizaciones-qa-v5', clienteId] }),
      qc.invalidateQueries({ queryKey: ['campanas-cartera-v2'] }),
      qc.invalidateQueries({ queryKey: ['campana-indicadores'] }),
    ]);
  }
  if (!isAdmin) return null;

  async function guardar() {
    setGuardando(true); setError(''); setMensaje('');
    try {
      await registrarConsentimiento(clienteId, revisionInicial.current === undefined ? historial.data?.[0]?.revision ?? null : revisionInicial.current, form);
      await refrescarComercial(); revisionInicial.current = undefined; setMensaje('Consentimiento comercial guardado con historial. No habilita envíos por sí solo.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo registrar.'); }
    finally { setGuardando(false); }
  }
  async function guardarQA() {
    setQaOcupado(true); setQaError(''); setQaMensaje('');
    try {
      await registrarAutorizacionQA(clienteId, { ...qa, kommo_contact_id: Number(qaContacto) });
      await refrescarComercial(); setQaMensaje('Autorización QA registrada por separado. No es consentimiento comercial y admite un único intento.');
    } catch (e) { setQaError(e instanceof Error ? e.message : 'No se pudo registrar la autorización QA.'); }
    finally { setQaOcupado(false); }
  }
  async function revocarQA(id: string) {
    setQaOcupado(true); setQaError(''); setQaMensaje('');
    try {
      await revocarAutorizacionQA(id, motivoRevocacion); await refrescarComercial();
      setMotivoRevocacion(''); setQaMensaje('Autorización QA revocada. El alcance privado quedó cerrado.');
    } catch (e) { setQaError(e instanceof Error ? e.message : 'No se pudo revocar la autorización QA.'); }
    finally { setQaOcupado(false); }
  }
  async function guardarBaja() {
    setBajaOcupado(true); setBajaError(''); setBajaMensaje('');
    try {
      const r = await registrarBajaAdministrativa({ ...baja, kommo_contact_id: bajaContacto ? Number(bajaContacto) : null });
      await refrescarComercial();
      setBajaMensaje(r?.resultado === 'duplicado' ? 'Esta BAJA ya estaba registrada; no se creó otro evento.' : r ? `BAJA registrada: ${r.revocados} consentimiento(s) comercial(es) y ${r.qa_revocadas} autorización(es) QA revocadas.` : 'BAJA registrada.');
    } catch (e) { setBajaError(e instanceof Error ? e.message : 'No se pudo registrar BAJA.'); }
    finally { setBajaOcupado(false); }
  }

  const bloqueoComercial = guardando || historial.isLoading || historial.isError;
  const bloqueoQA = !AUTORIZACION_QA_HABILITADA || qaOcupado || campanas.isLoading || campanas.isError;
  return <section aria-label="Consentimiento promocional" className="space-y-5 rounded-lg border p-3">
    <div className="space-y-3">
      <h2 className="font-semibold">Consentimiento promocional</h2>
      <p className="text-sm text-muted-foreground">Registro comercial individual con evidencia e historial. Contratos, cumpleaños, conversaciones previas y autorizaciones QA no son consentimiento promocional. Un nuevo otorgamiento no levanta automáticamente una BAJA verificada.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Acción de consentimiento<select disabled={bloqueoComercial} className="block w-full rounded border bg-background p-2" value={form.estado} onChange={e => editar({ estado: e.target.value as RegistroConsentimiento['estado'] })}><option value="otorgado">Registrar otorgamiento acreditado</option><option value="revocado">Registrar revocación</option></select></label>
        <label className="text-sm">Teléfono autorizado<Input disabled={bloqueoComercial} value={form.telefono} onChange={e => editar({ telefono: e.target.value })} placeholder="Formato internacional" /></label>
        <label className="text-sm">Origen del consentimiento<Input disabled={bloqueoComercial} value={form.origen} onChange={e => editar({ origen: e.target.value.toUpperCase() })} /></label>
        <label className="text-sm">Referencia de evidencia verificable<Input disabled={bloqueoComercial} value={form.evidencia} onChange={e => editar({ evidencia: e.target.value })} /></label>
        <label className="text-sm">Versión del texto autorizado<Input disabled={bloqueoComercial} value={form.texto_version} onChange={e => editar({ texto_version: e.target.value.toUpperCase() })} /></label>
        <label className="text-sm">Fecha y hora con zona (ISO 8601)<Input disabled={bloqueoComercial} value={form.ocurrido_at} onChange={e => editar({ ocurrido_at: e.target.value })} placeholder="AAAA-MM-DDTHH:mm:ss-05:00" /></label>
      </div>
      <Button disabled={!ALMACEN_CAMPANAS_HABILITADO || bloqueoComercial} onClick={guardar}>Registrar consentimiento comercial</Button>
      {mensaje && <p role="status" className="text-sm">{mensaje}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {historial.isError && <p role="alert" className="text-sm text-destructive">No se pudo consultar el historial. No equivale a ausencia de consentimiento.</p>}
      {historial.isLoading && <p>Cargando historial de consentimiento…</p>}
      {!historial.isLoading && !historial.isError && historial.data?.length === 0 && <p className="text-sm">Sin consentimiento promocional registrado.</p>}
      {historial.data?.map(c => <div key={c.id} className="space-y-1 border-t pt-2 text-sm"><p>Revisión {c.revision} · {c.estado} · {c.ocurrido_at} · {c.origen}</p><p className="break-words">Evidencia: {c.evidencia} · Texto: {c.texto_version}</p><p className="break-all">Usuario responsable: {c.registrado_por} · Registrado: {c.created_at}</p></div>)}
    </div>

    <div className="space-y-3 border-t pt-4" aria-label="Autorización exclusiva de QA">
      <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">Autorización exclusiva de QA</h2><Badge variant="outline">NO ES CONSENTIMIENTO COMERCIAL</Badge></div>
      <p className="text-sm text-muted-foreground">Vinculada a cliente, contacto, teléfono, campaña y versión. Máximo 48 horas y un único intento; vencer, revocar o consumir la autorización la inutiliza, incluso con resultado incierto. No permite comunicaciones comerciales posteriores.</p>
      {!AUTORIZACION_QA_HABILITADA && <p className="rounded border border-dashed p-2 text-sm">Preparada, pendiente de la migración 04. Este formulario y el historial no registran nada todavía.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">Campaña y versión<select disabled={bloqueoQA} className="block w-full rounded border bg-background p-2" value={qa.campana_id} onChange={e => { const c = campanas.data?.find(x => x.id === e.target.value); setQa(prev => ({ ...prev, campana_id: e.target.value, campana_revision: c?.revision ?? 1 })); }}>
          <option value="">Seleccione una campaña</option>{campanas.data?.filter(c => !['cancelada', 'finalizada', 'archivada'].includes(c.estado)).map(c => <option key={`${c.id}:${c.revision}`} value={c.id}>{c.contenido.nombre} · versión {c.revision} · {c.estado}</option>) }
        </select></label>
        <label className="text-sm">Contacto Kommo<Input disabled={bloqueoQA} inputMode="numeric" value={qaContacto} onChange={e => setQaContacto(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="text-sm">Teléfono verificado<Input disabled={bloqueoQA} value={qa.telefono} onChange={e => setQa(prev => ({ ...prev, telefono: e.target.value }))} placeholder="+51999999999" /></label>
        <label className="text-sm sm:col-span-2">Evidencia de autorización<Input disabled={bloqueoQA} value={qa.evidencia} onChange={e => setQa(prev => ({ ...prev, evidencia: e.target.value }))} /></label>
        <label className="text-sm">Otorgamiento (ISO 8601 con zona)<Input disabled={bloqueoQA} value={qa.otorgado_at} onChange={e => setQa(prev => ({ ...prev, otorgado_at: e.target.value }))} placeholder="AAAA-MM-DDTHH:mm:ss-05:00" /></label>
        <label className="text-sm">Vencimiento · máximo 48 h<Input disabled={bloqueoQA} value={qa.expira_at} onChange={e => setQa(prev => ({ ...prev, expira_at: e.target.value }))} placeholder="AAAA-MM-DDTHH:mm:ss-05:00" /></label>
      </div>
      {campanas.isError && <p role="alert" className="text-sm text-destructive">No se pudieron consultar las campañas. No se puede vincular una autorización QA.</p>}
      <Button variant="outline" disabled={bloqueoQA || !qa.campana_id} onClick={guardarQA}>Registrar autorización exclusiva de QA</Button>
      {qaMensaje && <p role="status" className="text-sm">{qaMensaje}</p>}
      {qaError && <p role="alert" className="text-sm text-destructive">{qaError}</p>}
      <h3 className="border-t pt-3 text-sm font-medium">Historial de autorizaciones QA</h3>
      {!AUTORIZACION_QA_HABILITADA && <p className="text-sm text-muted-foreground">Los estados vigente, vencida, consumida y revocada se mostrarán aquí después de instalar la migración.</p>}
      {AUTORIZACION_QA_HABILITADA && <div className="space-y-2">
        <label className="block text-sm">Motivo para revocar una autorización vigente<Input value={motivoRevocacion} onChange={e => setMotivoRevocacion(e.target.value)} disabled={qaOcupado} /></label>
        {historialQA.isLoading && <p>Cargando historial QA…</p>}
        {historialQA.isError && <p role="alert" className="text-sm text-destructive">No se pudo consultar el historial QA. No equivale a ausencia de autorizaciones.</p>}
        {!historialQA.isLoading && !historialQA.isError && historialQA.data?.length === 0 && <p className="text-sm">Sin autorizaciones QA registradas.</p>}
        {historialQA.data?.map(q => <div key={q.id} className="space-y-1 rounded border p-2 text-sm"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{ESTADO_QA[q.estado_actual]}</Badge><span>Campaña {q.campana_id} · versión {q.campana_revision}</span></div><p>Contacto {q.kommo_contact_id} · {q.telefono} · otorgada {q.otorgado_at} · vence {q.expira_at}</p><p className="break-words">Evidencia: {q.evidencia} · Responsable: {q.otorgado_por}</p>{q.consumido_at && <p>Consumida: {q.consumido_at} · Resultado: {q.resultado ?? 'pendiente de conciliación'}</p>}{q.revocado_at && <p>Revocada: {q.revocado_at} · {q.motivo_revocacion}</p>}<Button size="sm" variant="ghost" disabled={q.estado_actual !== 'vigente' || qaOcupado || motivoRevocacion.trim().length < 5} onClick={() => revocarQA(q.id)}>Revocar autorización QA</Button></div>)}
      </div>}
    </div>

    <div className="space-y-3 border-t pt-4" aria-label="BAJA administrativa">
      <h2 className="font-semibold">Registrar BAJA verificada</h2>
      <p className="text-sm text-muted-foreground">Registra una respuesta BAJA comprobada en Kommo. Revoca los consentimientos comerciales de todas las fichas que usan ese número y las autorizaciones QA vigentes. La lectura de mensajes sigue siendo manual; Kommo no se modifica.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Referencia única de BAJA<Input disabled={!AUTORIZACION_QA_HABILITADA || bajaOcupado} value={baja.mensaje_id} onChange={e => setBaja(prev => ({ ...prev, mensaje_id: e.target.value }))} placeholder="Conversación y mensaje" /></label>
        <label className="text-sm">Teléfono que respondió BAJA<Input disabled={!AUTORIZACION_QA_HABILITADA || bajaOcupado} value={baja.telefono} onChange={e => setBaja(prev => ({ ...prev, telefono: e.target.value }))} /></label>
        <label className="text-sm">Contacto Kommo · opcional<Input disabled={!AUTORIZACION_QA_HABILITADA || bajaOcupado} inputMode="numeric" value={bajaContacto} onChange={e => setBajaContacto(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="text-sm">Recibida (ISO 8601 con zona)<Input disabled={!AUTORIZACION_QA_HABILITADA || bajaOcupado} value={baja.recibido_at} onChange={e => setBaja(prev => ({ ...prev, recibido_at: e.target.value }))} /></label>
        <label className="text-sm sm:col-span-2">Evidencia administrativa<Input disabled={!AUTORIZACION_QA_HABILITADA || bajaOcupado} value={baja.evidencia} onChange={e => setBaja(prev => ({ ...prev, evidencia: e.target.value }))} placeholder="RESPUESTA BAJA EN CHAT KOMMO, fecha y conversación" /></label>
      </div>
      <Button variant="outline" disabled={!AUTORIZACION_QA_HABILITADA || bajaOcupado} onClick={guardarBaja}>Registrar BAJA verificada</Button>
      {bajaMensaje && <p role="status" className="text-sm">{bajaMensaje}</p>}
      {bajaError && <p role="alert" className="text-sm text-destructive">{bajaError}</p>}
    </div>
    <p className="text-xs text-muted-foreground">Registrar evidencia no acredita identidad en Kommo ni habilita envíos. La revocación prevalece. Un número compartido por varias fichas nunca recibe envíos.</p>
  </section>;
}
