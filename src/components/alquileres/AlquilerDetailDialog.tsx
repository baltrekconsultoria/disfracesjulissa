import { useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { FileSignature, FileText, Printer, Truck } from "lucide-react";
import { useAlquiler, type Alquiler } from "@/hooks/useAlquileres";
import { useUbicaciones } from "@/hooks/useUbicaciones";
import { generarContratoPDFFromAlquiler, generarProformaPDFFromAlquiler } from "./ContractPDF";
import { format } from "date-fns";

interface Props {
  alquilerId: string | null;
  open: boolean;
  onClose: () => void;
  onFinalizar?: (alquiler: Alquiler) => void;
}


const fmtDate = (d?: string | null) => (d ? format(new Date(d), "dd/MM/yyyy") : "—");
const money = (v?: number | null) => (v == null ? "—" : `S/ ${Number(v).toFixed(2)}`);

export default function AlquilerDetailDialog({ alquilerId, open, onClose, onFinalizar }: Props) {
  const { data: alquiler, isLoading } = useAlquiler(alquilerId);
  const { data: ubicaciones = [] } = useUbicaciones();


  const nameOf = (id?: string | null) =>
    id ? ubicaciones.find((u) => u.id === id)?.nombre ?? "—" : "—";

  const traslado = (alquiler as any)?.traslado ?? null;
  const requiereTraslado = !!alquiler?.requiere_traslado;
  const trasladoEntregado = !requiereTraslado || traslado?.estado === "recepcionado";
  const contratoGenerado = !!alquiler?.contrato_generado_at;

  // 3 exclusive modes
  const modo: "proforma" | "pendiente" | "contrato" = !trasladoEntregado
    ? "proforma"
    : !contratoGenerado
      ? "pendiente"
      : "contrato";

  const almacenOrigen = useMemo(
    () => nameOf(alquiler?.almacen_origen_id ?? traslado?.almacen_origen_id),
    [alquiler, traslado, ubicaciones]
  );
  const almacenDestino = useMemo(
    () => nameOf(alquiler?.almacen_destino_id ?? traslado?.almacen_destino_id),
    [alquiler, traslado, ubicaciones]
  );

  const handleProforma = () => {
    if (!alquiler) return;
    generarProformaPDFFromAlquiler(alquiler as any, {
      almacen_origen: almacenOrigen,
      almacen_destino: almacenDestino,
      fecha_limite_traslado: traslado?.fecha_limite ?? null,
    });
  };

  const handleContrato = () => {
    if (!alquiler) return;
    generarContratoPDFFromAlquiler(alquiler as any);
  };

  const estadoColor: Record<string, string> = {
    reservado: "bg-info/10 text-info border-info/20",
    activo: "bg-warning/10 text-warning border-warning/20",
    devuelto: "bg-success/10 text-success border-success/20",
    observado: "bg-[hsl(30,80%,50%)]/10 text-[hsl(30,80%,50%)] border-[hsl(30,80%,50%)]/20",
    vencido: "bg-destructive/10 text-destructive border-destructive/20",
    perdido: "bg-destructive/10 text-destructive border-destructive/20",
  };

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
              {modo === "pendiente" ? (
                <Badge variant="outline" className="bg-info/10 text-info border-info/20">
                  <FileSignature className="h-3 w-3 mr-1" /> Pendiente de generar contrato
                </Badge>
              ) : (
                <Badge variant="outline" className={estadoColor[alquiler.estado]}>{alquiler.estado}</Badge>
              )}
              {requiereTraslado && (
                <Badge variant="outline" className="border-warning text-warning">
                  <Truck className="h-3 w-3 mr-1" /> Traslado: {traslado?.estado ?? "—"}
                </Badge>
              )}
            </div>

            <section>
              <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">Cliente</h3>
              <div className="rounded-md border p-3 space-y-1">
                <p><b>Nombre:</b> {alquiler.clientes?.nombre ?? "—"}</p>
                <p><b>DNI:</b> {alquiler.clientes?.dni ?? "—"} · <b>Teléfono:</b> {alquiler.clientes?.telefono ?? "—"}</p>
                <p><b>Dirección:</b> {alquiler.clientes?.direccion ?? "—"}</p>
                <p><b>Garantía:</b> {(alquiler.garantia_tipo ?? "—").toUpperCase()} · <b>Monto:</b> S/ {Number(alquiler.garantia ?? 0).toFixed(2)}</p>
                <p><b>Medio de pago:</b> {((alquiler as any).medio_pago ?? "—")}</p>
              </div>
            </section>

            <section>
              <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">Disfraz</h3>
              <div className="rounded-md border p-3 space-y-1">
                <p>
                  <span className="font-mono">{alquiler.disfraces?.sku}</span> — {alquiler.disfraces?.nombre}
                  {(alquiler.disfraces as any)?.talla ? ` (Talla ${(alquiler.disfraces as any).talla})` : ""}
                </p>
                {alquiler.detalles && <p className="text-muted-foreground">{alquiler.detalles}</p>}
              </div>
            </section>

            <section>
              <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">Fechas y montos</h3>
              <div className="rounded-md border p-3 grid grid-cols-2 gap-y-1">
                <p><b>Recoge:</b> {fmtDate(alquiler.fecha_recoge)}</p>
                <p><b>Devuelve:</b> {fmtDate(alquiler.fecha_devuelve)}</p>
                <p><b>Total:</b> {money(alquiler.total)}</p>
                <p><b>A cuenta:</b> {money(alquiler.a_cuenta)}</p>
                <p><b>Resta:</b> {money((alquiler.total ?? 0) - (alquiler.a_cuenta ?? 0))}</p>
                {alquiler.actividad && <p className="col-span-2"><b>Actividad:</b> {alquiler.actividad}</p>}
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

            {alquiler.notas && (
              <section>
                <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">Notas internas</h3>
                <div className="rounded-md border p-3 whitespace-pre-wrap">{alquiler.notas}</div>
              </section>
            )}

            <Separator />
            <p className="text-xs text-muted-foreground">
              {modo === "proforma"
                ? "El disfraz aún está en traslado interno. Solo se puede imprimir la proforma de reserva."
                : modo === "pendiente"
                  ? "El disfraz ya llegó al almacén de entrega. Genera el contrato definitivo para que el cliente firme al recoger."
                  : "Contrato definitivo ya generado. Puedes editar los datos o reimprimir una copia."}
            </p>
          </div>
        )}

        <DialogFooter className="gap-2 flex-wrap">
          {modo === "proforma" && (
            <Button variant="outline" onClick={handleProforma}>
              <Printer className="h-4 w-4 mr-2" /> Imprimir proforma
            </Button>
          )}
          {modo === "pendiente" && (
            <Button onClick={() => alquiler && onFinalizar?.(alquiler as Alquiler)}>
              <FileSignature className="h-4 w-4 mr-2" /> Generar contrato
            </Button>
          )}
          {modo === "contrato" && (
            <>
              <Button onClick={() => alquiler && onFinalizar?.(alquiler as Alquiler)}>
                <FileSignature className="h-4 w-4 mr-2" /> Editar contrato
              </Button>
              <Button variant="outline" onClick={handleContrato}>
                <Printer className="h-4 w-4 mr-2" /> Reimprimir contrato
              </Button>
            </>
          )}
          <Button variant="ghost" onClick={onClose}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
