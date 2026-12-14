import { useMemo, useState } from "react";
import { textoSede } from "@/lib/constants";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { FileSignature, FileText, Printer, Truck, CheckCircle2, UserCog, AlertTriangle, Ban, LockKeyhole } from "lucide-react";
import { useAlquiler, type Alquiler } from "@/hooks/useAlquileres";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { generarContratoPDFByNumero } from "./ContractPDF";
import KommoEnvioStatus from "./KommoEnvioStatus";
import ClienteEditDialog from "./ClienteEditDialog";
import CorregirContratoDialog, { puedeCorregirContrato, useContratoCorrecciones } from "./CorregirContratoDialog";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { motivosFichaIncompleta } from "@/lib/cliente";
import { muestraPendienteRecibi } from "@/lib/recibi";
import { esAlquilerLegado, identidadNoVerificada } from "@/lib/legado";

import { muestraAccionCancelar } from "@/lib/cancelacion";
import CancelarAlquilerDialog from "./CancelarAlquilerDialog";

import { useAlquilerPagos, useAnularPago } from "@/hooks/useAlquilerPagos";
import { totalPagado, saldo, estadoPago } from "@/lib/pagos";
import RegistrarPagoDialog from "./RegistrarPagoDialog";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";

interface Props {
  alquilerId: string | null;
  open: boolean;
  onClose: () => void;
  onFinalizar?: (alquiler: Alquiler) => void;
  onEntregar?: (alquiler: Alquiler) => void;
}

import { fmtFechaCalendario } from "@/lib/fechas";

const fmtDate = (d?: string | null) => (d ? format(new Date(d), "dd/MM/yyyy") : "—");
const fmtDateTime = (d?: string | null) => (d ? format(new Date(d), "dd/MM/yyyy HH:mm") : "—");
const money = (v?: number | null) => (v == null ? "—" : `S/ ${Number(v).toFixed(2)}`);

export default function AlquilerDetailDialog({ alquilerId, open, onClose, onFinalizar, onEntregar }: Props) {
  const { data: alquiler, isLoading } = useAlquiler(alquilerId);
  const { data: ubicaciones = [] } = useUbicaciones();
  const [confirmTraslado, setConfirmTraslado] = useState(false);
  const [editCliente, setEditCliente] = useState(false);
  const [cancelarOpen, setCancelarOpen] = useState(false);
  const [pagoOpen, setPagoOpen] = useState(false);
  const qc = useQueryClient();
  const [corregirOpen, setCorregirOpen] = useState(false);
  const [ofrecerPdf, setOfrecerPdf] = useState(false);
  const { isAdmin } = useAuth();
  const { hasPermission } = usePermissions();
  const { data: correcciones = [] } = useContratoCorrecciones(alquiler?.contrato_generado_at ? alquiler.numero_contrato : null);
  const puedeCorregir = puedeCorregirContrato(isAdmin, hasPermission("alquileres" as any, "write"), alquiler?.contratos?.sellado_at ?? alquiler?.contrato_generado_at);
  const identidadContrato = alquiler?.contratos ? {
    nombre: alquiler.contratos.cliente_nombre_snapshot,
    dni: alquiler.contratos.cliente_dni_snapshot,
    telefono: alquiler.contratos.cliente_telefono_snapshot,
    direccion: alquiler.contratos.cliente_direccion_snapshot,
  } : alquiler?.clientes ?? null;
  const faltantesCliente = motivosFichaIncompleta(identidadContrato);

  const nameOf = (id?: string | null) =>
    id ? ubicaciones.find((u) => u.id === id)?.nombre ?? "—" : "—";

  const traslado = (alquiler as any)?.traslado ?? null;
  const requiereTraslado = !!alquiler?.requiere_traslado;
  const trasladoEntregado = !requiereTraslado || traslado?.estado === "recepcionado";
  const contratoGenerado = !!alquiler?.contrato_generado_at;
  const recibiFirmado = !!alquiler?.firma_recibi;
  const puedeCancelar = !!alquiler && muestraAccionCancelar(alquiler as any);

  // Modos SOLO DE UI (no son estados de negocio).
  // "pendiente_recibi" sólo aplica si el alquiler sigue siendo elegible (activo/reservado).
  // "cerrado_sin_recibi": contrato en estado final sin firma RECIBÍ (ya no corresponde registrarla).
  // "completo" queda reservado a contratos con firma RECIBÍ registrada.
  const modo: "pendiente_aceptado" | "pendiente_recibi" | "cerrado_sin_recibi" | "completo" =
    !contratoGenerado
      ? "pendiente_aceptado"
      : muestraPendienteRecibi(alquiler as any)
        ? "pendiente_recibi"
        : recibiFirmado
          ? "completo"
          : "cerrado_sin_recibi";


  const items = useMemo(() => {
    const list = ((alquiler as any)?.items ?? []) as any[];
    if (list.length > 0) return list;
    return alquiler
      ? [{
          id: alquiler.id,
          estado: alquiler.estado,
          total: alquiler.total,
          a_cuenta: alquiler.a_cuenta,
          requiere_traslado: alquiler.requiere_traslado,
          detalles: alquiler.detalles,
          disfraces: alquiler.disfraces,
        }]
      : [];
  }, [alquiler]);

  // Los montos son a nivel de CONTRATO: se guardan repetidos en cada fila del
  // mismo numero_contrato. Nunca deben sumarse por ítem.
  const totalContrato = Number(alquiler?.total ?? 0);
  const { data: pagos = [] } = useAlquilerPagos(alquiler?.numero_contrato ?? null);
  const anularPago = useAnularPago();
  const pagadoContrato = totalPagado(pagos);
  const saldoContrato = saldo(totalContrato, pagos);
  const estado = estadoPago(totalContrato, pagos);


  const almacenOrigen = useMemo(
    () => nameOf(alquiler?.almacen_origen_id ?? traslado?.almacen_origen_id),
    [alquiler, traslado, ubicaciones]
  );
  const almacenDestino = useMemo(
    () => nameOf(alquiler?.almacen_destino_id ?? traslado?.almacen_destino_id),
    [alquiler, traslado, ubicaciones]
  );

  const handleReimprimir = () => {
    if (!alquiler) return;
    generarContratoPDFByNumero(alquiler.numero_contrato);
  };

  const estadoColor: Record<string, string> = {
    reservado: "bg-info/10 text-info border-info/20",
    activo: "bg-warning/10 text-warning border-warning/20",
    devuelto: "bg-success/10 text-success border-success/20",
    observado: "bg-[hsl(30,80%,50%)]/10 text-[hsl(30,80%,50%)] border-[hsl(30,80%,50%)]/20",
    vencido: "bg-destructive/10 text-destructive border-destructive/20",
    perdido: "bg-destructive/10 text-destructive border-destructive/20",
    anulado: "bg-muted text-muted-foreground border-border",
  };

  const estadoLabel = (e?: string | null) => (e === "anulado" ? "Cancelado" : e ?? "—");

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Detalle del contrato {alquiler ? `N° ${alquiler.numero_contrato}` : ""}
          </DialogTitle>
        </DialogHeader>

        {isLoading && <p className="text-sm text-muted-foreground py-6 text-center">Cargando…</p>}

        {alquiler && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              {modo === "pendiente_aceptado" ? (
                <Badge variant="outline" className="bg-info/10 text-info border-info/20">
                  <FileSignature className="h-3 w-3 mr-1" /> Pendiente firma ACEPTADO
                </Badge>
              ) : modo === "pendiente_recibi" ? (
                <Badge variant="outline" className="bg-warning/10 text-warning border-warning/20">
                  <FileSignature className="h-3 w-3 mr-1" /> Pendiente firma RECIBÍ
                </Badge>
              ) : (
                <Badge variant="outline" className={estadoColor[alquiler.estado]}>{estadoLabel(alquiler.estado)}</Badge>
              )}
              {requiereTraslado && (
                <Badge variant="outline" className="border-warning text-warning">
                  <Truck className="h-3 w-3 mr-1" /> Traslado: {traslado?.estado ?? "—"}
                </Badge>
              )}
              {esAlquilerLegado(alquiler) && (
                <Badge variant="outline" className="bg-muted text-muted-foreground border-border">
                  Registro histórico · previo al flujo de contratos
                </Badge>
              )}
            </div>


            <section>
              <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">Cliente</h3>
              <div className="rounded-md border p-3 space-y-1">
                {faltantesCliente.length > 0 && (
                  <div className="mb-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-warning flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                       Los datos registrados en este contrato están incompletos (falta {faltantesCliente.join(", ")}).
                       Un contrato firmado solo puede corregirse mediante el procedimiento legal administrado.
                    </span>
                  </div>
                )}
                 <p><b>Nombre:</b> {identidadContrato?.nombre ?? "—"}</p>
                 {identidadNoVerificada(identidadContrato?.nombre) && (
                   <p className="text-xs text-muted-foreground">
                     Identidad no verificada: registro histórico sin nombre real recuperable.
                   </p>
                 )}

                 <p><b>DNI:</b> {identidadContrato?.dni ?? "—"} · <b>Teléfono:</b> {identidadContrato?.telefono ?? "—"}</p>
                 <p><b>Dirección:</b> {identidadContrato?.direccion ?? "—"}</p>
                 {contratoGenerado ? (
                   <>
                     <p className="flex items-center gap-1 text-xs text-muted-foreground pt-1">
                       <LockKeyhole className="h-3.5 w-3.5" /> Datos preservados al firmar ACEPTADO
                     </p>
                     {alquiler.estado !== "anulado" && (puedeCorregir ? (
                       <Button variant="outline" size="sm" className="mt-1" onClick={() => setCorregirOpen(true)}>
                         <UserCog className="h-4 w-4 mr-2" /> Corregir datos del contrato
                       </Button>
                     ) : (
                       <p className="text-xs text-muted-foreground">Pasaron más de 24 h desde la firma: solo Administración puede corregir los datos.</p>
                     ))}
                     {correcciones.length > 0 && (
                       <div className="mt-2 rounded-md border bg-muted/30 p-2 text-xs space-y-1">
                         <p className="font-medium">Correcciones de este contrato</p>
                         {correcciones.map((c: any) => (
                           <p key={c.id}>
                             {fmtDateTime(c.created_at)} · {c.motivo} — antes: {c.antes?.cliente_nombre_snapshot ?? "—"} / {c.antes?.cliente_dni_snapshot ?? "—"}
                           </p>
                         ))}
                       </div>
                     )}
                   </>
                 ) : (
                   <Button variant="outline" size="sm" className="mt-1" onClick={() => setEditCliente(true)}>
                     <UserCog className="h-4 w-4 mr-2" /> Editar ficha para este contrato
                   </Button>
                 )}
                {alquiler.garantia_tipo ? (
                  <p><b>Garantía:</b> {(alquiler.garantia_tipo ?? "—").toUpperCase()} · <b>Monto:</b> S/ {Number(alquiler.garantia ?? 0).toFixed(2)}{alquiler.garantia_doc ? ` · N° ${alquiler.garantia_doc}` : ""}</p>
                ) : (
                  <p><b>Garantía:</b> <span className="text-warning">PENDIENTE</span> — se registra al firmar RECIBÍ</p>
                )}
                {alquiler.garantia_titular_nombre && (
                  <p><b>Garantía a nombre de:</b> {alquiler.garantia_titular_nombre} {alquiler.garantia_titular_doc_tipo && alquiler.garantia_titular_doc_numero ? `· ${alquiler.garantia_titular_doc_tipo} N° ${alquiler.garantia_titular_doc_numero}` : ""} {alquiler.garantia_titular_relacion ? `(${alquiler.garantia_titular_relacion})` : ""}</p>
                )}
                <p><b>Medio de pago:</b> {((alquiler as any).medio_pago ?? "—")}</p>
                <p><b>Sede de recojo y devolución:</b> {textoSede((alquiler as any).sede_recojo) ?? "No registrada"}</p>
                {(() => {
                  const c: any = (alquiler as any).contratos;
                  const sellado = !!c?.sellado_at;
                  const val: boolean | null | undefined = sellado ? c?.cliente_acepta_datos_snapshot : (alquiler as any).clientes?.acepta_datos_personales;
                  const at: string | null = sellado ? c?.cliente_acepta_datos_at_snapshot : null;
                  return (
                    <div className="pt-1">
                      <p className="flex items-center gap-2 flex-wrap">
                        <b>Tratamiento de datos (Cláusula 6):</b>
                        {val === true ? (
                          <Badge variant="outline" className="border-success/40 bg-success/10 text-success">SÍ AUTORIZÓ</Badge>
                        ) : val === false ? (
                          <Badge variant="outline" className="border-destructive/40 bg-destructive/10 text-destructive">NO AUTORIZÓ</Badge>
                        ) : (
                          <span className="text-muted-foreground">No registrado</span>
                        )}
                      </p>
                      {val != null && (
                        <p className="text-xs text-muted-foreground">
                          {val ? "Autoriza el uso de sus datos para comunicaciones relacionadas al servicio." : "No se enviarán comunicaciones comerciales."}
                          {at ? ` Otorgada el ${fmtDateTime(at)}.` : ""}
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            </section>

            <section>
              <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">
                {items.length > 1 ? `Disfraces (${items.length})` : "Disfraz"}
              </h3>
              <div className="rounded-md border divide-y">
                {items.map((it: any) => (
                  <div key={it.id} className="p-3 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono">{it.disfraces?.sku}</span>
                      <span>— {it.disfraces?.nombre}</span>
                      {it.disfraces?.talla ? <span>(Talla {it.disfraces.talla})</span> : null}
                      {it.estado && (
                        <Badge variant="outline" className={estadoColor[it.estado]}>{estadoLabel(it.estado)}</Badge>
                      )}
                      {it.requiere_traslado && (
                        <Badge variant="outline" className="border-warning text-warning text-[10px]">
                          <Truck className="h-3 w-3 mr-1" /> Traslado
                        </Badge>
                      )}
                      {it.disfraces?.precio_alquiler != null && (
                        <span className="ml-auto text-muted-foreground">{money(it.disfraces.precio_alquiler)}</span>
                      )}
                    </div>
                    {it.detalles && <p className="text-muted-foreground text-xs">{it.detalles}</p>}
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">Fechas y montos</h3>
              <div className="rounded-md border p-3 grid grid-cols-2 gap-y-1">
                <p><b>Recoge:</b> {fmtFechaCalendario(alquiler.fecha_recoge)}</p>
                <p><b>Devuelve:</b> {fmtFechaCalendario(alquiler.fecha_devuelve)}</p>
                <p><b>Total:</b> {money(totalContrato)}</p>
                {Number((alquiler as any).descuento ?? 0) > 0 && (alquiler as any).importe_original != null && (
                  <p className="col-span-2 text-xs" data-testid="descuento-contrato">
                    Alquiler {money(Number((alquiler as any).importe_original))} − Descuento por promoción {money(Number((alquiler as any).descuento))} (garantía sin descuento)
                  </p>
                )}
                <p><b>Pagado:</b> {money(pagadoContrato)}</p>
                <p><b>Saldo:</b> {money(saldoContrato)}</p>
                {items.length > 1 && (
                  <p className="col-span-2 text-xs text-muted-foreground">
                    Montos del contrato completo ({items.length} disfraces).
                  </p>
                )}
                {alquiler.actividad && <p className="col-span-2"><b>Actividad:</b> {alquiler.actividad}</p>}
              </div>
            </section>

            <section>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">Pagos</h3>
                <Badge
                  variant="outline"
                  className={
                    estado === "CANCELADO"
                      ? "bg-success/10 text-success border-success/20"
                      : estado === "PARCIAL"
                        ? "bg-warning/10 text-warning border-warning/20"
                        : "bg-destructive/10 text-destructive border-destructive/20"
                  }
                >
                  {estado === "CANCELADO" ? "CANCELADO" : estado === "PARCIAL" ? "PAGO PARCIAL" : "PENDIENTE DE PAGO"}
                </Badge>
              </div>
              <div className="rounded-md border p-3 space-y-2 text-xs">
                {pagos.length === 0 && <p className="text-muted-foreground">Sin pagos registrados.</p>}
                {pagos.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2">
                    <span className={p.anulado_at ? "line-through text-muted-foreground" : ""}>
                      {fmtDateTime(p.created_at)} · {p.medio_pago ?? "—"}
                      {p.nota ? ` · ${p.nota}` : ""}
                    </span>
                    <span className="flex items-center gap-2">
                      <b className={p.anulado_at ? "line-through text-muted-foreground" : ""}>{money(Number(p.monto))}</b>
                      {!p.anulado_at && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-xs"
                          onClick={() => {
                            const motivo = window.prompt("Motivo de la anulación del pago:");
                            if (motivo && motivo.trim()) anularPago.mutate({ id: p.id, motivo });
                          }}
                        >
                          Anular
                        </Button>
                      )}
                    </span>
                  </div>
                ))}
                {saldoContrato > 0 && (
                  <Button size="sm" className="mt-1" onClick={() => setPagoOpen(true)}>
                    Registrar pago (saldo {money(saldoContrato)})
                  </Button>
                )}
              </div>
            </section>



            <section>
              <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">Firmas</h3>
              <div className="rounded-md border p-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="font-semibold text-foreground mb-1 flex items-center gap-1">
                    {contratoGenerado && <CheckCircle2 className="h-3.5 w-3.5 text-success" />} ACEPTADO
                  </p>
                   <p><b>Cliente:</b> {identidadContrato?.nombre ?? "—"}</p>
                   <p><b>DNI:</b> {identidadContrato?.dni ?? "—"}</p>
                  <p><b>Firmado:</b> {fmtDateTime((alquiler as any).firma_cliente_at)}</p>
                </div>
                <div>
                  <p className="font-semibold text-foreground mb-1 flex items-center gap-1">
                    {recibiFirmado && <CheckCircle2 className="h-3.5 w-3.5 text-success" />} RECIBÍ
                  </p>
                  {recibiFirmado ? (
                    <>
                       <p><b>Recoge:</b> {alquiler.recoge_nombre ?? identidadContrato?.nombre ?? "—"}</p>
                      {alquiler.recoge_doc_numero && (
                        <p><b>{alquiler.recoge_doc_tipo}:</b> {alquiler.recoge_doc_numero}</p>
                      )}
                      {alquiler.recoge_relacion && alquiler.recoge_relacion !== "TITULAR" && (
                        <p><b>Relación:</b> {alquiler.recoge_relacion}</p>
                      )}
                      <p><b>Recibido:</b> {fmtDateTime(alquiler.firma_recibi_at)}</p>
                    </>
                  ) : modo === "cerrado_sin_recibi" ? (
                    <p className="text-muted-foreground italic">
                      Firma RECIBÍ no registrada. Por el estado actual del contrato ({estadoLabel(alquiler.estado)}) ya no corresponde registrarla.
                    </p>
                  ) : (
                    <p className="text-muted-foreground italic">Pendiente al recoger el disfraz</p>
                  )}

                </div>
              </div>
            </section>

            {requiereTraslado && (
              <section>
                <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">Traslado interno</h3>
                <div className="rounded-md border p-3 space-y-1">
                  <p><b>Origen:</b> {almacenOrigen}</p>
                  <p><b>Destino:</b> {almacenDestino}</p>
                  <p><b>Estado:</b> {traslado?.estado ?? "—"}</p>
                  {traslado?.fecha_limite && (
                    <p><b>Fecha límite:</b> {fmtDate(traslado.fecha_limite)}</p>
                  )}
                </div>
              </section>
            )}

            {alquiler.estado === "anulado" && (
              <section>
                <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">Cancelación</h3>
                <div className="rounded-md border p-3 space-y-1">
                  <p><b>Motivo:</b> {(alquiler as any).motivo_anulacion ?? "—"}</p>
                  <p><b>Fecha:</b> {fmtDateTime((alquiler as any).anulado_at)}</p>
                </div>
              </section>
            )}

            {alquiler.notas && (
              <section>
                <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">Notas internas</h3>
                <div className="rounded-md border p-3 whitespace-pre-wrap">{alquiler.notas}</div>
              </section>
            )}

            {alquiler.contrato_generado_at && (
              <KommoEnvioStatus
                numeroContrato={alquiler.numero_contrato}
                momentos={alquiler.firma_recibi ? ["ACEPTADO", "RECIBI"] : ["ACEPTADO"]}
                clienteId={alquiler.cliente_id}
                 clienteTelefono={identidadContrato?.telefono ?? null}
              />
            )}

            <Separator />
            <p className={`text-xs ${modo === "pendiente_recibi" && !trasladoEntregado ? "text-warning" : "text-muted-foreground"}`}>
              {modo === "pendiente_aceptado"
                ? "Falta generar el contrato y capturar la firma ACEPTADO del cliente (reserva)."
                : modo === "pendiente_recibi"
                  ? trasladoEntregado
                    ? "Contrato generado y firmado ACEPTADO. Cuando el cliente venga a recoger, captura la firma RECIBÍ."
                    : `El traslado interno aún figura como "${traslado?.estado ?? "pendiente"}". Puedes entregar igual si el disfraz ya está físicamente en el almacén: se pedirá confirmación.`
                  : modo === "completo"
                    ? "Contrato completo: ambas firmas (ACEPTADO y RECIBÍ) registradas."
                    : `El contrato figura como "${estadoLabel(alquiler.estado)}": la firma RECIBÍ no está registrada y ya no corresponde registrarla.`}


            </p>
          </div>
        )}

        <DialogFooter className="gap-2 flex-wrap">
          {modo === "pendiente_aceptado" && (
            <Button onClick={() => alquiler && onFinalizar?.(alquiler as Alquiler)}>
              <FileSignature className="h-4 w-4 mr-2" /> Generar contrato (firma ACEPTADO)
            </Button>
          )}
          {modo === "pendiente_recibi" && (
            <>
              <Button
                onClick={() => {
                  if (!alquiler) return;
                  if (!trasladoEntregado) { setConfirmTraslado(true); return; }
                  onEntregar?.(alquiler as Alquiler);
                }}
              >
                <FileSignature className="h-4 w-4 mr-2" /> Entregar y firmar RECIBÍ
              </Button>
              <Button variant="outline" onClick={handleReimprimir}>
                <Printer className="h-4 w-4 mr-2" /> Reimprimir reserva
              </Button>
            </>
          )}
          {modo === "completo" && (
            <>
              <Button onClick={() => alquiler && onFinalizar?.(alquiler as Alquiler)} variant="outline">
                <FileSignature className="h-4 w-4 mr-2" /> Editar contrato
              </Button>
              <Button onClick={handleReimprimir}>
                <Printer className="h-4 w-4 mr-2" /> Reimprimir contrato
              </Button>
            </>
          )}
          {modo === "cerrado_sin_recibi" && contratoGenerado && (
            <Button variant="outline" onClick={handleReimprimir}>
              <Printer className="h-4 w-4 mr-2" /> Reimprimir contrato
            </Button>
          )}

          {puedeCancelar && (
            <Button variant="destructive" onClick={() => setCancelarOpen(true)}>
              <Ban className="h-4 w-4 mr-2" /> Cancelar alquiler
            </Button>
          )}

          <Button variant="ghost" onClick={onClose}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={confirmTraslado} onOpenChange={setConfirmTraslado}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Truck className="h-5 w-5 text-warning" /> Traslado interno pendiente
            </AlertDialogTitle>
            <AlertDialogDescription>
              El disfraz aún figura en traslado (estado: {traslado?.estado ?? "pendiente"}) hacia {almacenDestino}.
              ¿Confirmas que ya está físicamente en el almacén de entrega? Se dejará constancia en las notas internas del contrato.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmTraslado(false);
                if (alquiler) onEntregar?.(alquiler as Alquiler);
              }}
            >
              Sí, continuar con la entrega
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CancelarAlquilerDialog
        alquiler={(alquiler as any) ?? null}
        open={cancelarOpen}
        onClose={() => setCancelarOpen(false)}
        onCancelado={onClose}
      />

      {alquiler && (
        <RegistrarPagoDialog
          open={pagoOpen}
          onClose={() => setPagoOpen(false)}
          numeroContrato={alquiler.numero_contrato}
          saldoPendiente={saldoContrato}
          medioPagoSugerido={alquiler.medio_pago}
        />
      )}

      {alquiler && (
        <CorregirContratoDialog
          numeroContrato={alquiler.numero_contrato}
          identidad={identidadContrato}
          open={corregirOpen}
          onClose={() => setCorregirOpen(false)}
          onSaved={() => setOfrecerPdf(true)}
        />
      )}

      <AlertDialog open={ofrecerPdf} onOpenChange={setOfrecerPdf}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Datos actualizados. ¿Generar el PDF corregido?</AlertDialogTitle>
            <AlertDialogDescription>
              Se genera el contrato con los datos nuevos; firma, número, disfraces y montos se mantienen.
              Si ya se envió por WhatsApp/Kommo, use "Reintentar" en el estado de envío para mandar el archivo corregido.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Ahora no</AlertDialogCancel>
            <AlertDialogAction onClick={() => setTimeout(handleReimprimir, 400)}>Generar PDF</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ClienteEditDialog
        cliente={alquiler?.cliente_id ? { ...(alquiler.clientes ?? {}), id: alquiler.cliente_id } as any : null}
        open={editCliente}
        onClose={() => setEditCliente(false)}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: ["alquiler"] });
          qc.invalidateQueries({ queryKey: ["alquileres"] });
          qc.invalidateQueries({ queryKey: ["clientes"] });
          qc.invalidateQueries({ queryKey: ["contratos"] });
        }}
      />

    </Dialog>
  );
}
