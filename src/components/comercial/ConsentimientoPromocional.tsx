import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { ALMACEN_CAMPANAS_HABILITADO } from '@/lib/comercial/campanasAlmacen';
import { consultarConsentimientos, registrarConsentimiento, type RegistroConsentimiento } from '@/lib/comercial/consentimientoPromocional';
import { CONSENTIMIENTO_EN_CONTRATO_HABILITADO, RESULTADO_ACEPTACION, listarAceptacionesContrato } from '@/lib/comercial/consentimientoContrato';
import { AUTORIZACION_QA_HABILITADA, registrarBajaAdministrativa, validarBajaAdministrativa, type RegistroBaja } from '@/lib/comercial/autorizacionQa';
import { ahoraLimaLocal, estadoConsentimiento, fechaHoraLimaAIso, fmtFechaHoraLima } from '@/lib/comercial/fichaComercial';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

const BAJA_INICIAL: RegistroBaja = { mensaje_id: '', telefono: '', kommo_contact_id: null, recibido_at: '', evidencia: '' };
const ESTADO_HISTORIAL = { otorgado: 'Autorización registrada', revocado: 'Revocación registrada' } as const;
function Dato({ label, value }: { label: string; value?: string | null }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words font-medium">{value || 'Sin registrar'}</dd></div>;
}

/** Consentimiento comercial real y BAJA. Las herramientas de QA viven aparte, en HerramientasQa. */
export default function ConsentimientoPromocional({ clienteId, telefonoActual, aceptacionesContrato = CONSENTIMIENTO_EN_CONTRATO_HABILITADO }: { clienteId: string; telefonoActual?: string | null; aceptacionesContrato?: boolean }) {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const revisionInicial = useRef<number | null | undefined>(undefined);
  const [form, setForm] = useState<RegistroConsentimiento>({ estado: 'otorgado', telefono: '', origen: '', evidencia: '', texto_version: '', ocurrido_at: '' });
  const [fechaLocal, setFechaLocal] = useState('');
  const [error, setError] = useState(''); const [mensaje, setMensaje] = useState(''); const [guardando, setGuardando] = useState(false);
  const [baja, setBaja] = useState<RegistroBaja>(BAJA_INICIAL); const [bajaContacto, setBajaContacto] = useState(''); const [bajaFecha, setBajaFecha] = useState('');
  const [bajaError, setBajaError] = useState(''); const [bajaMensaje, setBajaMensaje] = useState(''); const [bajaOcupado, setBajaOcupado] = useState(false);
  const [confirmarBaja, setConfirmarBaja] = useState(false);

  const historial = useQuery({ queryKey: ['consentimientos-v5', clienteId], enabled: isAdmin && ALMACEN_CAMPANAS_HABILITADO, queryFn: () => consultarConsentimientos(clienteId) });
  const aceptaciones = useQuery({ queryKey: ['aceptaciones-contrato-v5', clienteId], enabled: isAdmin && aceptacionesContrato, queryFn: () => listarAceptacionesContrato(clienteId) });
  const bajas = useQuery({ queryKey: ['bajas-v5'], enabled: isAdmin && ALMACEN_CAMPANAS_HABILITADO, staleTime: 60_000, queryFn: async () => {
    const { data, error: err } = await supabase.rpc('clientes_con_baja_v5' as never);
    if (err || !Array.isArray(data)) throw new Error('No se pudo consultar las solicitudes de BAJA.');
    return data as string[];
  } });

  function editar(patch: Partial<RegistroConsentimiento>) {
    if (revisionInicial.current === undefined) revisionInicial.current = historial.data?.[0]?.revision ?? null;
    setForm(prev => ({ ...prev, ...patch })); setMensaje('');
  }
  async function refrescarComercial() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['consentimientos-v5', clienteId] }),
      qc.invalidateQueries({ queryKey: ['bajas-v5'] }),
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
      await refrescarComercial(); revisionInicial.current = undefined;
      setMensaje(form.estado === 'otorgado' ? 'Autorización guardada en el historial del cliente.' : 'Revocación guardada en el historial del cliente.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo registrar.'); }
    finally { setGuardando(false); }
  }
  const bajaCompleta = (): RegistroBaja => ({ ...baja, kommo_contact_id: bajaContacto ? Number(bajaContacto) : null });
  function revisarBaja() {
    setBajaMensaje('');
    const invalido = validarBajaAdministrativa(bajaCompleta());
    if (invalido) { setBajaError(invalido); return; }
    setBajaError(''); setConfirmarBaja(true);
  }
  async function guardarBaja() {
    setBajaOcupado(true); setBajaError(''); setBajaMensaje('');
    try {
      const r = await registrarBajaAdministrativa(bajaCompleta());
      await refrescarComercial();
      setBajaMensaje(r?.resultado === 'duplicado' ? 'Esta solicitud de BAJA ya estaba registrada; no se creó otro registro.' : r ? `BAJA registrada. Autorizaciones comerciales revocadas: ${r.revocados}. Autorizaciones de prueba revocadas: ${r.qa_revocadas}.` : 'BAJA registrada.');
    } catch (e) { setBajaError(e instanceof Error ? e.message : 'No se pudo registrar la BAJA.'); }
    finally { setBajaOcupado(false); setConfirmarBaja(false); }
  }

  const bloqueoComercial = guardando || historial.isLoading || historial.isError;
  const bloqueoBaja = !AUTORIZACION_QA_HABILITADA || bajaOcupado;
  const registros = historial.data ?? [];
  const ultimo = [...registros].sort((a, b) => b.revision - a.revision)[0];
  const estado = historial.isSuccess && bajas.isSuccess ? estadoConsentimiento(registros, telefonoActual, bajas.data.includes(clienteId)) : null;
  const esRevocacion = form.estado === 'revocado';
  const maximo = ahoraLimaLocal();
  return <section aria-label="Consentimiento comercial por WhatsApp" className="space-y-5 rounded-lg border p-3">
    <div className="space-y-3">
      <h2 className="font-semibold">Consentimiento comercial por WhatsApp</h2>
      <p className="text-sm text-muted-foreground">Autorización del cliente para recibir campañas y saludos comerciales por WhatsApp. Un contrato, un cumpleaños registrado o una conversación previa no equivalen a esta autorización.</p>
      <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
        <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium">Estado actual:</span>
          {historial.isLoading || bajas.isLoading ? <span className="text-sm">Consultando…</span> : estado ? <Badge variant={estado.vigente ? 'default' : 'secondary'}>{estado.etiqueta}</Badge> : <span role="alert" className="text-sm text-destructive">No se pudo consultar. No equivale a ausencia de consentimiento.</span>}
        </div>
        {estado && <p className="text-sm text-muted-foreground">{estado.detalle}</p>}
        {ultimo && <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <Dato label="Teléfono autorizado" value={ultimo.telefono}/>
          <Dato label="Origen de la autorización" value={ultimo.origen}/>
          <Dato label="Evidencia del consentimiento" value={ultimo.evidencia}/>
          <Dato label={ultimo.estado === 'revocado' ? 'Fecha de revocación' : 'Fecha de otorgamiento'} value={fmtFechaHoraLima(ultimo.ocurrido_at)}/>
        </dl>}
      </div>

      <h3 className="text-sm font-medium">Registrar o revocar el consentimiento</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Qué desea registrar<select disabled={bloqueoComercial} className="block w-full rounded border bg-background p-2" value={form.estado} onChange={e => editar({ estado: e.target.value as RegistroConsentimiento['estado'] })}><option value="otorgado">El cliente autoriza recibir mensajes comerciales</option><option value="revocado">El cliente retira su autorización</option></select></label>
        <label className="text-sm">Teléfono autorizado<Input disabled={bloqueoComercial} value={form.telefono} onChange={e => editar({ telefono: e.target.value })} placeholder="+51999999999" /></label>
        <label className="text-sm">Origen de la autorización<Input disabled={bloqueoComercial} value={form.origen} onChange={e => editar({ origen: e.target.value.toUpperCase() })} placeholder="FORMULARIO EN TIENDA, WHATSAPP…" /></label>
        <label className="text-sm">Evidencia del consentimiento<Input disabled={bloqueoComercial} value={form.evidencia} onChange={e => editar({ evidencia: e.target.value })} placeholder="Dónde consta: documento, conversación, foto…" /></label>
        <label className="text-sm">Texto que aceptó el cliente (nombre o versión)<Input disabled={bloqueoComercial} value={form.texto_version} onChange={e => editar({ texto_version: e.target.value.toUpperCase() })} placeholder="AUTORIZACIÓN COMERCIAL V1" /></label>
        <label className="text-sm">{esRevocacion ? 'Fecha y hora de la revocación' : 'Fecha y hora de otorgamiento'} (hora de Perú)<Input type="datetime-local" max={maximo} disabled={bloqueoComercial} value={fechaLocal} onChange={e => { setFechaLocal(e.target.value); editar({ ocurrido_at: fechaHoraLimaAIso(e.target.value) }); }} /></label>
      </div>
      <Button disabled={!ALMACEN_CAMPANAS_HABILITADO || bloqueoComercial} onClick={guardar}>{esRevocacion ? 'Registrar revocación' : 'Registrar consentimiento'}</Button>
      {mensaje && <p role="status" className="text-sm">{mensaje}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <h3 className="border-t pt-3 text-sm font-medium">Historial de autorizaciones</h3>
      {historial.isError && <p role="alert" className="text-sm text-destructive">No se pudo consultar el historial. No equivale a ausencia de consentimiento.</p>}
      {historial.isLoading && <p className="text-sm">Cargando historial…</p>}
      {historial.isSuccess && registros.length === 0 && <p className="text-sm text-muted-foreground">Sin registros todavía.</p>}
      {registros.map(c => <div key={c.id} className="space-y-1 rounded border p-2 text-sm">
        <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{ESTADO_HISTORIAL[c.estado] ?? c.estado}</Badge><span>{fmtFechaHoraLima(c.ocurrido_at)}</span><span className="text-muted-foreground">Registro n.º {c.revision}</span></div>
        <p className="break-words">Teléfono: {c.telefono} · Origen: {c.origen}</p>
        <p className="break-words">Evidencia: {c.evidencia} · Texto aceptado: {c.texto_version}</p>
        <p className="break-all text-xs text-muted-foreground">Anotado el {fmtFechaHoraLima(c.created_at)} · Usuario: {c.registrado_por}</p>
      </div>)}
      {aceptacionesContrato && <div className="space-y-2 border-t pt-3" aria-label="Autorizaciones marcadas al firmar contratos">
        <h3 className="text-sm font-medium">Autorizaciones marcadas al firmar contratos</h3>
        <p className="text-xs text-muted-foreground">Cada vez que el cliente marcó la casilla opcional al firmar un contrato. Se conserva el texto exacto que aceptó, aunque el texto cambie después.</p>
        {aceptaciones.isError && <p role="alert" className="text-sm text-destructive">No se pudo consultar.</p>}
        {aceptaciones.isSuccess && aceptaciones.data.length === 0 && <p className="text-sm text-muted-foreground">El cliente no ha marcado la casilla en ningún contrato.</p>}
        {(aceptaciones.data ?? []).map(a => <div key={a.id} className="space-y-1 rounded border p-2 text-sm">
          <div className="flex flex-wrap items-center gap-2"><Badge variant={RESULTADO_ACEPTACION[a.resultado]?.efectiva ? 'default' : 'secondary'}>{RESULTADO_ACEPTACION[a.resultado]?.etiqueta ?? a.resultado}</Badge><span>Contrato N° {a.numero_contrato}</span><span className="text-muted-foreground">Firmado el {fmtFechaHoraLima(a.firma_at)}</span></div>
          <p className="break-words">Teléfono: {a.telefono ?? 'Sin registrar'} · Versión del texto: {a.texto_version}</p>
          <details><summary className="cursor-pointer text-xs text-muted-foreground">Ver el texto que aceptó el cliente</summary><p className="mt-1 text-xs">{a.texto}</p></details>
          <p className="break-all text-xs text-muted-foreground">Referencia de la aceptación: {a.id}</p>
        </div>)}
      </div>}
    </div>

    <div className="space-y-3 border-t pt-4" aria-label="Registrar solicitud de BAJA">
      <h2 className="font-semibold">Registrar solicitud de BAJA</h2>
      <p className="text-sm text-muted-foreground">Registra la solicitud de un cliente que ha decidido dejar de recibir comunicaciones comerciales por WhatsApp. Esta acción bloquea futuros envíos al número indicado.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Referencia de la conversación o mensaje en Kommo<Input disabled={bloqueoBaja} value={baja.mensaje_id} onChange={e => setBaja(prev => ({ ...prev, mensaje_id: e.target.value }))} placeholder="Número de conversación y mensaje" /></label>
        <label className="text-sm">Teléfono del cliente<Input disabled={bloqueoBaja} value={baja.telefono} onChange={e => setBaja(prev => ({ ...prev, telefono: e.target.value }))} placeholder="+51999999999" /></label>
        <label className="text-sm">Contacto Kommo (opcional)<Input disabled={bloqueoBaja} inputMode="numeric" value={bajaContacto} onChange={e => setBajaContacto(e.target.value.replace(/\D/g, ''))} placeholder="Número del contacto en Kommo" /></label>
        <label className="text-sm">Fecha y hora de la solicitud (hora de Perú)<Input type="datetime-local" max={maximo} disabled={bloqueoBaja} value={bajaFecha} onChange={e => { setBajaFecha(e.target.value); setBaja(prev => ({ ...prev, recibido_at: fechaHoraLimaAIso(e.target.value) })); }} /></label>
        <label className="text-sm sm:col-span-2">Evidencia de la solicitud<Input disabled={bloqueoBaja} value={baja.evidencia} onChange={e => setBaja(prev => ({ ...prev, evidencia: e.target.value }))} placeholder="Ejemplo: el cliente respondió BAJA en el chat de Kommo" /></label>
      </div>
      <Button variant="outline" disabled={bloqueoBaja} onClick={revisarBaja}>Registrar solicitud de BAJA</Button>
      {bajaMensaje && <p role="status" className="text-sm">{bajaMensaje}</p>}
      {bajaError && <p role="alert" className="text-sm text-destructive">{bajaError}</p>}
      <p className="text-xs text-muted-foreground">La BAJA prevalece sobre cualquier autorización y se aplica a todas las fichas que usan ese número. Kommo no se modifica.</p>
    </div>
    <AlertDialog open={confirmarBaja} onOpenChange={o => { if (!o && !bajaOcupado) setConfirmarBaja(false); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>Confirmar solicitud de BAJA</AlertDialogTitle><AlertDialogDescription>La BAJA afecta las comunicaciones comerciales asociadas al número {baja.telefono}: se revocan sus autorizaciones y se bloquean los futuros envíos de campañas y saludos comerciales a ese número, en todas las fichas que lo usan. No afecta contratos ni mensajes operativos.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={bajaOcupado}>Cancelar</AlertDialogCancel><AlertDialogAction disabled={bajaOcupado} onClick={e => { e.preventDefault(); void guardarBaja(); }}>Confirmar BAJA</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </section>;
}
