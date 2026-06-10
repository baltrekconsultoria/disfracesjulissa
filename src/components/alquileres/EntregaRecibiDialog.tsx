import { useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileSignature, Truck, AlertTriangle, Eraser } from "lucide-react";
import { toast } from "sonner";
import SignaturePad, { type SignaturePadHandle } from "./SignaturePad";
import { useFirmarRecibi, type Alquiler } from "@/hooks/useAlquileres";
import { generarContratoPDFFromAlquiler } from "./ContractPDF";

interface Props {
  alquiler: Alquiler | null;
  open: boolean;
  onClose: () => void;
}

type RecogeMode = "titular" | "otro";
type GarantiaTitular = "titular" | "quien_recoge" | "tercero";

const DOC_TIPOS = ["DNI", "CE", "PASAPORTE", "BREVETE"] as const;
const RELACIONES = ["FAMILIAR", "AMIGO", "MENSAJERO", "PAREJA", "OTRO"] as const;

export default function EntregaRecibiDialog({ alquiler, open, onClose }: Props) {
  const padRef = useRef<SignaturePadHandle>(null);
  const firmar = useFirmarRecibi();

  const [recogeMode, setRecogeMode] = useState<RecogeMode>("titular");
  const [recogeNombre, setRecogeNombre] = useState("");
  const [recogeDocTipo, setRecogeDocTipo] = useState<string>("DNI");
  const [recogeDocNumero, setRecogeDocNumero] = useState("");
  const [recogeRelacion, setRecogeRelacion] = useState<string>("FAMILIAR");

  const esEfectivo = (alquiler?.medio_pago ?? "").toUpperCase() === "EFECTIVO" ||
    (alquiler?.garantia_tipo ?? "").toLowerCase().split(/[,;\/]/).map((s) => s.trim()).includes("efectivo");


  const [garantiaTitular, setGarantiaTitular] = useState<GarantiaTitular>("titular");
  const [terceroNombre, setTerceroNombre] = useState("");
  const [terceroRelacion, setTerceroRelacion] = useState("");

  const [firmaEmpty, setFirmaEmpty] = useState(true);

  const traslado = (alquiler as any)?.traslado ?? null;
  const trasladoBloquea = useMemo(() => {
    if (!alquiler?.requiere_traslado) return false;
    return traslado?.estado !== "recepcionado";
  }, [alquiler, traslado]);

  const reset = () => {
    padRef.current?.clear();
    setRecogeMode("titular");
    setRecogeNombre("");
    setRecogeDocTipo("DNI");
    setRecogeDocNumero("");
    setRecogeRelacion("FAMILIAR");
    setGarantiaTitular("titular");
    setTerceroNombre("");
    setTerceroRelacion("");
    setFirmaEmpty(true);
  };

  const handleClose = () => { reset(); onClose(); };

  const handleSubmit = async () => {
    if (!alquiler) return;
    if (trasladoBloquea) {
      toast.error("El disfraz aún no ha sido recepcionado en el almacén de entrega");
      return;
    }
    if (padRef.current?.isEmpty()) {
      toast.error("Falta la firma RECIBÍ");
      return;
    }
    if (recogeMode === "otro") {
      if (!recogeNombre.trim()) { toast.error("Falta el nombre de quien recoge"); return; }
      if (!recogeDocNumero.trim()) { toast.error("Falta el N° de documento"); return; }
    }
    if (!esEfectivo && garantiaTitular === "tercero" && !terceroNombre.trim()) {
      toast.error("Falta el nombre del titular de la garantía"); return;
    }

    const firma = padRef.current!.toDataURL();

    // Resolve recoge_* fields
    const recoge =
      recogeMode === "titular"
        ? { nombre: null, doc_tipo: null, doc_numero: null, relacion: "TITULAR" }
        : {
          nombre: recogeNombre.trim(),
          doc_tipo: recogeDocTipo,
          doc_numero: recogeDocNumero.trim(),
          relacion: recogeRelacion,
        };

    // Resolve garantia_titular_*
    let gtNombre: string | null = null;
    let gtRelacion: string | null = null;
    if (!esEfectivo) {
      if (garantiaTitular === "titular") {
        gtNombre = alquiler.clientes?.nombre ?? null;
        gtRelacion = "TITULAR";
      } else if (garantiaTitular === "quien_recoge") {
        gtNombre = recogeMode === "otro" ? recogeNombre.trim() : (alquiler.clientes?.nombre ?? null);
        gtRelacion = "QUIEN_RECOGE";
      } else {
        gtNombre = terceroNombre.trim();
        gtRelacion = terceroRelacion.trim() || "TERCERO";
      }
    }

    const updated = await firmar.mutateAsync({
      id: alquiler.id,
      firma_recibi: firma,
      recoge_nombre: recoge.nombre,
      recoge_doc_tipo: recoge.doc_tipo,
      recoge_doc_numero: recoge.doc_numero,
      recoge_relacion: recoge.relacion,
      garantia_titular_nombre: gtNombre,
      garantia_titular_relacion: gtRelacion,
    });

    // Re-print contract with both signatures
    generarContratoPDFFromAlquiler(updated);
    handleClose();
  };

  if (!alquiler) return null;

  const titular = alquiler.clientes?.nombre ?? "—";

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSignature className="h-5 w-5 text-primary" />
            Entrega del disfraz — Firma RECIBÍ
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="rounded-md border p-3 bg-muted/30 space-y-1">
            <p className="text-xs uppercase text-muted-foreground tracking-wide">Contrato N° {alquiler.numero_contrato}</p>
            <p><b>Titular:</b> {titular} {alquiler.clientes?.dni ? `· DNI ${alquiler.clientes.dni}` : ""}</p>
            <p className="text-xs"><span className="font-mono">{alquiler.disfraces?.sku}</span> — {alquiler.disfraces?.nombre}</p>
          </div>

          {trasladoBloquea && (
            <div className="rounded-md border border-warning bg-warning/10 p-3 text-warning text-xs flex items-start gap-2">
              <Truck className="h-4 w-4 mt-0.5" />
              <span>El disfraz aún está en traslado interno (estado: {traslado?.estado ?? "—"}). Debe recepcionarse en el almacén de entrega antes de firmar RECIBÍ.</span>
            </div>
          )}

          {/* ¿Quién recoge? */}
          <section className="space-y-2">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">¿Quién recoge?</Label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={recogeMode === "titular" ? "default" : "outline"} onClick={() => setRecogeMode("titular")}>
                Mismo titular
              </Button>
              <Button type="button" size="sm" variant={recogeMode === "otro" ? "default" : "outline"} onClick={() => setRecogeMode("otro")}>
                Otra persona
              </Button>
            </div>
            {recogeMode === "otro" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                <div className="md:col-span-2">
                  <Label className="text-xs">Nombre completo</Label>
                  <Input value={recogeNombre} onChange={(e) => setRecogeNombre(e.target.value.toUpperCase())} placeholder="NOMBRES Y APELLIDOS" />
                </div>
                <div>
                  <Label className="text-xs">Tipo doc.</Label>
                  <Select value={recogeDocTipo} onValueChange={setRecogeDocTipo}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {DOC_TIPOS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">N° documento</Label>
                  <Input value={recogeDocNumero} onChange={(e) => setRecogeDocNumero(e.target.value)} />
                </div>
                <div className="md:col-span-2">
                  <Label className="text-xs">Relación con el titular</Label>
                  <Select value={recogeRelacion} onValueChange={setRecogeRelacion}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {RELACIONES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </section>

          {/* Garantía a nombre de */}
          {!esEfectivo && (
            <section className="space-y-2">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">Garantía a nombre de</Label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant={garantiaTitular === "titular" ? "default" : "outline"} onClick={() => setGarantiaTitular("titular")}>
                  Titular del contrato
                </Button>
                <Button type="button" size="sm" variant={garantiaTitular === "quien_recoge" ? "default" : "outline"} onClick={() => setGarantiaTitular("quien_recoge")}>
                  Quien recoge
                </Button>
                <Button type="button" size="sm" variant={garantiaTitular === "tercero" ? "default" : "outline"} onClick={() => setGarantiaTitular("tercero")}>
                  Tercero
                </Button>
              </div>
              {garantiaTitular === "tercero" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                  <div>
                    <Label className="text-xs">Nombre del titular de la garantía</Label>
                    <Input value={terceroNombre} onChange={(e) => setTerceroNombre(e.target.value.toUpperCase())} />
                  </div>
                  <div>
                    <Label className="text-xs">Relación</Label>
                    <Input value={terceroRelacion} onChange={(e) => setTerceroRelacion(e.target.value.toUpperCase())} placeholder="P.EJ. PADRE, AMIGO" />
                  </div>
                </div>
              )}
              {garantiaTitular !== "titular" && (
                <p className="text-[11px] text-muted-foreground flex items-start gap-1">
                  <AlertTriangle className="h-3 w-3 mt-0.5" />
                  La garantía no la deja el titular — quedará registrado en el contrato.
                </p>
              )}
            </section>
          )}

          {/* Firma */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">Firma RECIBÍ</Label>
              <Button type="button" variant="ghost" size="sm" onClick={() => padRef.current?.clear()}>
                <Eraser className="h-3.5 w-3.5 mr-1" /> Limpiar
              </Button>
            </div>
            <SignaturePad ref={padRef} height={220} onChange={(empty) => setFirmaEmpty(empty)} />
          </section>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={handleClose}>Cancelar</Button>
          <Button onClick={handleSubmit} disabled={firmar.isPending || trasladoBloquea || firmaEmpty}>
            <FileSignature className="h-4 w-4 mr-2" />
            {firmar.isPending ? "Registrando…" : "Confirmar entrega e imprimir"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
