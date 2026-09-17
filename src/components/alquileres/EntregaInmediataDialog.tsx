import { useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AlertTriangle, Eraser, FileSignature, FileText, UserCog, X } from "lucide-react";
import { toast } from "sonner";
import SignaturePad, { type SignaturePadHandle } from "./SignaturePad";
import ClienteEditDialog from "./ClienteEditDialog";
import { CONTRATO_CLAUSULAS } from "@/lib/constants";
import type { Cliente } from "@/hooks/useClientes";
import { GARANTIA_TIPOS, type GarantiaTipo, type FirmarRecibiPayload } from "@/hooks/useAlquileres";
import { money } from "@/lib/pagos";

const DOC_TIPOS = ["DNI", "CE", "PASAPORTE", "BREVETE"] as const;
const RELACIONES = ["FAMILIAR", "AMIGO", "MENSAJERO", "PAREJA", "OTRO"] as const;

const GARANTIA_LABEL: Record<string, string> = {
  dni: "DNI",
  brevete: "BREVETE",
  pasaporte: "PASAPORTE",
  efectivo: "EFECTIVO",
  otro: "OTRO",
};

type RecogeMode = "titular" | "otro";

/** Datos de entrega (RECIBÍ) capturados junto con la firma del contrato. */
export type DatosRecibi = Omit<FirmarRecibiPayload, "id" | "forzar_traslado_pendiente">;

export interface EntregaInmediataPayload {
  firmaAceptado: string;
  recibi: DatosRecibi;
}

interface Props {
  open: boolean;
  onClose: () => void;
  loading?: boolean;
  clienteId?: string | null;
  clienteNombre?: string;
  clienteDni?: string | null;
  clienteTelefono?: string | null;
  clienteDireccion?: string | null;
  onClienteActualizado?: (cliente: Cliente) => void;
  disfraces: { sku: string; nombre: string; talla?: string | null }[];
  total: number;
  aCuenta: number;
  requiereTraslado?: boolean;
  onConfirm: (payload: EntregaInmediataPayload) => Promise<void> | void;
}

/**
 * Ventana única para el caso "el cliente se lleva el disfraz ahora":
 * reúne la firma del contrato (ACEPTADO) y todos los datos de la entrega
 * (quién recoge, garantía y firma RECIBÍ) sin perder ningún campo ni validación.
 */
export default function EntregaInmediataDialog({
  open,
  onClose,
  loading,
  clienteId,
  clienteNombre,
  clienteDni,
  clienteTelefono,
  clienteDireccion,
  onClienteActualizado,
  disfraces,
  total,
  aCuenta,
  requiereTraslado,
  onConfirm,
}: Props) {
  const padAceptado = useRef<SignaturePadHandle>(null);
  const padRecibi = useRef<SignaturePadHandle>(null);
  const [aceptadoEmpty, setAceptadoEmpty] = useState(true);
  const [recibiEmpty, setRecibiEmpty] = useState(true);
  const [acepta, setAcepta] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [editCliente, setEditCliente] = useState(false);

  const [recogeMode, setRecogeMode] = useState<RecogeMode>("titular");
  const [recogeNombre, setRecogeNombre] = useState("");
  const [recogeDocTipo, setRecogeDocTipo] = useState<string>("DNI");
  const [recogeDocNumero, setRecogeDocNumero] = useState("");
  const [recogeRelacion, setRecogeRelacion] = useState<string>("FAMILIAR");

  const [garantiaTipos, setGarantiaTipos] = useState<GarantiaTipo[]>([]);
  const [garantiaDoc, setGarantiaDoc] = useState("");
  const [garantiaMonto, setGarantiaMonto] = useState("");
  const [garantiaOtraPersona, setGarantiaOtraPersona] = useState(false);
  const [terceroNombre, setTerceroNombre] = useState("");
  const [terceroDocTipo, setTerceroDocTipo] = useState<string>("DNI");
  const [terceroDocNumero, setTerceroDocNumero] = useState("");
  const [terceroRelacion, setTerceroRelacion] = useState("");

  const hasDocumento = garantiaTipos.some((t) => t !== "efectivo");
  const hasEfectivo = garantiaTipos.includes("efectivo" as GarantiaTipo);
  const docTipoLabel = garantiaTipos.find((t) => t !== "efectivo");
  const esEfectivoSolo = hasEfectivo && !hasDocumento;
  const saldo = useMemo(() => Math.max(0, Number(total || 0) - Number(aCuenta || 0)), [total, aCuenta]);

  /** Misma regla de combinación de garantías que la entrega normal. */
  const handleGarantiaTiposChange = (vals: string[]) => {
    let arr = (vals as GarantiaTipo[]).filter((v) => (GARANTIA_TIPOS as readonly string[]).includes(v));
    if (arr.length > 2) {
      toast.warning("Máximo 2 garantías permitidas");
      arr = arr.slice(-2);
    }
    const docTypes = arr.filter((t) => t !== "efectivo");
    if (docTypes.length > 1) {
      toast.warning("Sólo un tipo de documento. Combina con Efectivo si dejó ambos.");
      const efectivo = arr.includes("efectivo" as GarantiaTipo) ? ["efectivo" as GarantiaTipo] : [];
      arr = [docTypes[docTypes.length - 1], ...efectivo];
    }
    setGarantiaTipos(arr);
    const newDocType = arr.find((t) => t !== "efectivo");
    if (newDocType && !garantiaOtraPersona) {
      if (recogeMode === "otro" && recogeDocNumero.trim()) {
        setGarantiaDoc(recogeDocNumero.trim().toUpperCase());
      } else if (newDocType === "dni" && !garantiaDoc && clienteDni) {
        setGarantiaDoc(String(clienteDni).toUpperCase());
      }
    }
    if (!newDocType) setGarantiaDoc("");
    if (!arr.includes("efectivo" as GarantiaTipo)) setGarantiaMonto("");
  };

  const handleConfirm = async () => {
    if (padAceptado.current?.isEmpty()) { toast.error("Falta la firma del contrato (ACEPTADO)"); return; }
    if (!acepta) { toast.error("Falta marcar la aceptación de los términos y condiciones"); return; }
    if (padRecibi.current?.isEmpty()) { toast.error("Falta la firma de recepción (RECIBÍ)"); return; }

    if (recogeMode === "otro") {
      if (!recogeNombre.trim()) { toast.error("Falta el nombre de quien recoge"); return; }
      if (!recogeDocNumero.trim()) { toast.error("Falta el N° de documento"); return; }
    }
    if (garantiaTipos.length === 0) {
      toast.error("Selecciona al menos un tipo de garantía (documento o efectivo)");
      return;
    }
    if (hasDocumento && !garantiaDoc.trim()) { toast.error("Falta el N° del documento de garantía"); return; }
    if (hasEfectivo && !Number(garantiaMonto)) { toast.error("Falta el monto en efectivo de la garantía"); return; }
    if (!esEfectivoSolo && garantiaOtraPersona) {
      if (!terceroNombre.trim()) { toast.error("Falta el nombre del titular de la garantía"); return; }
      if (!terceroDocNumero.trim()) { toast.error("Falta el N° de documento del titular de la garantía"); return; }
    }

    const recoge =
      recogeMode === "titular"
        ? { nombre: null, doc_tipo: null, doc_numero: null, relacion: "TITULAR" }
        : {
          nombre: recogeNombre.trim(),
          doc_tipo: recogeDocTipo,
          doc_numero: recogeDocNumero.trim(),
          relacion: recogeRelacion,
        };

    let gtNombre: string | null = null;
    let gtRelacion: string | null = null;
    let gtDocTipo: string | null = null;
    let gtDocNumero: string | null = null;
    let docFinal = garantiaDoc.trim() || null;

    if (!esEfectivoSolo) {
      if (garantiaOtraPersona) {
        gtNombre = terceroNombre.trim();
        gtRelacion = terceroRelacion.trim() || "TERCERO";
        gtDocTipo = terceroDocTipo;
        gtDocNumero = terceroDocNumero.trim().toUpperCase();
        docFinal = gtDocNumero;
      } else if (recogeMode === "otro") {
        gtNombre = recogeNombre.trim();
        gtRelacion = "QUIEN_RECOGE";
        gtDocTipo = recogeDocTipo;
        gtDocNumero = recogeDocNumero.trim().toUpperCase();
        docFinal = gtDocNumero;
      }
    }

    await onConfirm({
      firmaAceptado: padAceptado.current!.toDataURL(),
      recibi: {
        firma_recibi: padRecibi.current!.toDataURL(),
        recoge_nombre: recoge.nombre,
        recoge_doc_tipo: recoge.doc_tipo,
        recoge_doc_numero: recoge.doc_numero,
        recoge_relacion: recoge.relacion,
        garantia_titular_nombre: gtNombre,
        garantia_titular_relacion: gtRelacion,
        garantia_titular_doc_tipo: gtDocTipo,
        garantia_titular_doc_numero: gtDocNumero,
        garantia_tipo: garantiaTipos.join(",") || null,
        garantia_doc: docFinal,
        garantia: Number(garantiaMonto) || null,
      },
    });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!o && !loading) onClose(); }}>
        <DialogContent className="max-w-3xl max-h-[95vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSignature className="h-5 w-5 text-primary" />
              Contrato y entrega — el cliente se lo lleva ahora
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 text-sm">
            {/* Cliente y disfraces */}
            <div className="rounded-md border bg-muted/30 p-3 grid sm:grid-cols-2 gap-3">
              <div>
                <span className="text-muted-foreground text-xs">Cliente</span>
                <p className="font-medium">{clienteNombre ?? "—"}</p>
                <p className="text-xs text-muted-foreground">Doc.: {clienteDni ?? "—"}</p>
                {clienteId && (
                  <Button type="button" variant="outline" size="sm" className="mt-2" disabled={loading} onClick={() => setEditCliente(true)}>
                    <UserCog className="h-3.5 w-3.5 mr-2" /> Corregir datos
                  </Button>
                )}
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Disfraces ({disfraces.length})</span>
                {disfraces.map((d) => (
                  <p key={d.sku} className="text-xs">
                    <span className="font-mono">{d.sku}</span> · {d.nombre}{d.talla ? ` · T ${d.talla}` : ""}
                  </p>
                ))}
                <p className="text-xs mt-1">
                  <b>Total:</b> {money(total)} · <b>A cuenta:</b> {money(aCuenta)} ·{" "}
                  <b className={saldo > 0 ? "text-destructive" : "text-success"}>Resta: {money(saldo)}</b>
                </p>
              </div>
            </div>

            {requiereTraslado && (
              <div className="flex items-start gap-2 text-xs text-warning">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>Hay traslado interno pendiente: la entrega se registrará igualmente con constancia interna.</span>
              </div>
            )}

            {/* ¿Quién recoge? */}
            <div className="rounded-md border p-3 space-y-2">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">¿Quién recoge?</Label>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant={recogeMode === "titular" ? "default" : "outline"} onClick={() => setRecogeMode("titular")}>
                  El titular
                </Button>
                <Button type="button" size="sm" variant={recogeMode === "otro" ? "default" : "outline"} onClick={() => setRecogeMode("otro")}>
                  Otra persona
                </Button>
              </div>
              {recogeMode === "otro" && (
                <div className="grid sm:grid-cols-2 gap-2 pt-1">
                  <div>
                    <Label className="text-xs">Nombre completo</Label>
                    <Input value={recogeNombre} onChange={(e) => setRecogeNombre(e.target.value.toUpperCase())} />
                  </div>
                  <div>
                    <Label className="text-xs">Tipo doc.</Label>
                    <Select value={recogeDocTipo} onValueChange={setRecogeDocTipo}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {DOC_TIPOS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">N° documento</Label>
                    <Input value={recogeDocNumero} onChange={(e) => setRecogeDocNumero(e.target.value.toUpperCase())} />
                  </div>
                  <div>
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
            </div>

            {/* Garantía */}
            <div className="rounded-md border p-3 space-y-2">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                Garantía recibida *
              </Label>
              <ToggleGroup
                type="multiple"
                value={garantiaTipos}
                onValueChange={handleGarantiaTiposChange}
                className="justify-start flex-wrap"
              >
                {GARANTIA_TIPOS.map((t) => (
                  <ToggleGroupItem key={t} value={t} aria-label={GARANTIA_LABEL[t]} className="px-3">
                    {GARANTIA_LABEL[t]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <div className="grid sm:grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">
                    N° documento {hasDocumento && docTipoLabel ? `(${GARANTIA_LABEL[docTipoLabel]})` : ""}
                  </Label>
                  <Input
                    value={garantiaDoc}
                    disabled={!hasDocumento}
                    onChange={(e) => setGarantiaDoc(e.target.value.toUpperCase())}
                    placeholder={!hasDocumento ? "N/A" : "N° del documento dejado en garantía"}
                  />
                </div>
                <div>
                  <Label className="text-xs">Monto efectivo S/ {hasEfectivo ? "*" : "(N/A)"}</Label>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={garantiaMonto}
                    disabled={!hasEfectivo}
                    onChange={(e) => setGarantiaMonto(e.target.value)}
                  />
                </div>
              </div>
              {!esEfectivoSolo && garantiaTipos.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-start gap-2">
                    <Checkbox
                      id="garantia-otra-persona"
                      checked={garantiaOtraPersona}
                      onCheckedChange={(v) => setGarantiaOtraPersona(v === true)}
                      className="mt-0.5"
                    />
                    <label htmlFor="garantia-otra-persona" className="text-xs cursor-pointer">
                      La garantía la deja otra persona (distinta al titular y a quien recoge)
                    </label>
                  </div>
                  {garantiaOtraPersona && (
                    <div className="grid sm:grid-cols-2 gap-2">
                      <div>
                        <Label className="text-xs">Nombre del titular de la garantía</Label>
                        <Input value={terceroNombre} onChange={(e) => setTerceroNombre(e.target.value.toUpperCase())} />
                      </div>
                      <div>
                        <Label className="text-xs">Tipo doc.</Label>
                        <Select value={terceroDocTipo} onValueChange={setTerceroDocTipo}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {DOC_TIPOS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-xs">N° documento</Label>
                        <Input value={terceroDocNumero} onChange={(e) => setTerceroDocNumero(e.target.value.toUpperCase())} />
                      </div>
                      <div>
                        <Label className="text-xs">Relación con el titular</Label>
                        <Input value={terceroRelacion} onChange={(e) => setTerceroRelacion(e.target.value.toUpperCase())} placeholder="Ej: MADRE" />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Firma ACEPTADO */}
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                1. Firma del contrato (ACEPTADO)
              </Label>
              <p className="text-xs text-muted-foreground">
                El cliente declara haber leído y aceptado las condiciones del contrato.
              </p>
              <SignaturePad ref={padAceptado} height={220} onChange={(e) => setAceptadoEmpty(e)} />
              <Button
                variant="outline"
                size="sm"
                onClick={() => { padAceptado.current?.clear(); setAceptadoEmpty(true); }}
                disabled={aceptadoEmpty || loading}
              >
                <Eraser className="h-4 w-4 mr-2" /> Borrar y volver a firmar
              </Button>
            </div>

            {/* Términos */}
            <div className="rounded-md border bg-muted/20 p-3 flex items-start gap-3">
              <Checkbox
                id="acepta-terminos-inmediata"
                checked={acepta}
                onCheckedChange={(v) => setAcepta(v === true)}
                disabled={loading}
                className="mt-0.5"
              />
              <div className="flex-1 space-y-2">
                <label htmlFor="acepta-terminos-inmediata" className="text-sm font-medium leading-snug cursor-pointer block">
                  El cliente acepta los términos y condiciones del contrato
                </label>
                <Button type="button" variant="link" size="sm" className="h-auto p-0 text-primary" onClick={() => setShowTerms(true)}>
                  <FileText className="h-3.5 w-3.5 mr-1" /> Ver términos y condiciones
                </Button>
              </div>
            </div>

            {/* Firma RECIBÍ */}
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                2. Firma de recepción (RECIBÍ)
              </Label>
              <p className="text-xs text-muted-foreground">
                El cliente declara haber recibido el/los disfraz(ces) en buen estado.
              </p>
              <SignaturePad ref={padRecibi} height={220} onChange={(e) => setRecibiEmpty(e)} />
              <div className="flex justify-between items-center gap-2 flex-wrap">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { padRecibi.current?.clear(); setRecibiEmpty(true); }}
                  disabled={recibiEmpty || loading}
                >
                  <Eraser className="h-4 w-4 mr-2" /> Borrar y volver a firmar
                </Button>
                <p className="text-xs text-muted-foreground hidden sm:block">
                  Recomendación: coloque la tablet en orientación horizontal.
                </p>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="ghost" size="lg" onClick={onClose} disabled={loading}>
              <X className="h-4 w-4 mr-2" /> Cancelar
            </Button>
            <Button
              size="lg"
              onClick={() => void handleConfirm()}
              disabled={aceptadoEmpty || recibiEmpty || !acepta || loading}
            >
              <FileSignature className="h-4 w-4 mr-2" />
              {loading ? "Guardando…" : "Generar contrato y registrar entrega"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showTerms} onOpenChange={setShowTerms}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              Términos y condiciones del contrato
            </DialogTitle>
          </DialogHeader>
          <ol className="space-y-4 text-sm leading-relaxed overflow-y-auto pr-2 list-decimal list-outside pl-6">
            {CONTRATO_CLAUSULAS.map((c, i) => (
              <li key={i} className="pl-1">{c}</li>
            ))}
          </ol>
          <DialogFooter>
            <Button onClick={() => setShowTerms(false)}>Cerrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ClienteEditDialog
        cliente={
          clienteId
            ? ({
              id: clienteId,
              nombre: clienteNombre ?? "",
              dni: clienteDni ?? null,
              telefono: clienteTelefono ?? null,
              direccion: clienteDireccion ?? null,
            } as any)
            : null
        }
        open={editCliente}
        onClose={() => setEditCliente(false)}
        onSaved={(c) => onClienteActualizado?.(c)}
      />
    </>
  );
}
