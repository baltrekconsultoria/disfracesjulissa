import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Eraser, FileSignature, FileText, UserCog, X } from "lucide-react";
import SignaturePad, { type SignaturePadHandle } from "./SignaturePad";
import ClienteEditDialog from "./ClienteEditDialog";
import AutorizacionComercialCasilla from "./AutorizacionComercialCasilla";
import { CONTRATO_CLAUSULAS } from "@/lib/constants";
import type { Cliente } from "@/hooks/useClientes";

interface Props {
  open: boolean;
  onClose: () => void;
  numeroContrato?: string;
  clienteId?: string | null;
  clienteNombre?: string;
  clienteDni?: string | null;
  clienteTelefono?: string | null;
  clienteDireccion?: string | null;
  /** Called after the client record is corrected from this dialog. */
  onClienteActualizado?: (cliente: Cliente) => void;
  disfrazSku?: string;
  disfrazNombre?: string;
  /** Called with the PNG data URL when the user confirms. `autorizaComercial` is the optional box, never required. */
  onConfirm: (dataUrl: string, opciones?: { autorizaComercial: boolean }) => Promise<void> | void;
  /** Muestra la casilla opcional de autorización comercial por WhatsApp. */
  ofrecerAutorizacionComercial?: boolean;
  loading?: boolean;
}

export default function FirmaClienteDialog({
  open,
  onClose,
  numeroContrato,
  clienteId,
  clienteNombre,
  clienteDni,
  clienteTelefono,
  clienteDireccion,
  onClienteActualizado,
  disfrazSku,
  disfrazNombre,
  onConfirm,
  ofrecerAutorizacionComercial = false,
  loading,
}: Props) {
  const padRef = useRef<SignaturePadHandle | null>(null);
  const [empty, setEmpty] = useState(true);
  const [acepta, setAcepta] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [editCliente, setEditCliente] = useState(false);
  const [autorizaComercial, setAutorizaComercial] = useState(false);
  // La autorización nunca se arrastra de un cliente o contrato anterior: cada apertura empieza desmarcada.
  useEffect(() => { setAutorizaComercial(false); }, [open, clienteId]);

  const handleClear = () => {
    padRef.current?.clear();
    setEmpty(true);
  };

  const handleConfirm = async () => {
    if (!padRef.current || padRef.current.isEmpty() || !acepta) return;
    const dataUrl = padRef.current.toDataURL();
    await onConfirm(dataUrl, { autorizaComercial: ofrecerAutorizacionComercial && autorizaComercial });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-3xl max-h-[95vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSignature className="h-5 w-5 text-primary" />
              Firma del cliente {numeroContrato ? `— Contrato N° ${numeroContrato}` : ""}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-md border bg-muted/30 p-3 text-sm grid sm:grid-cols-2 gap-1">
              <div>
                <span className="text-muted-foreground text-xs">Cliente</span>
                <p className="font-medium">{clienteNombre ?? "—"}</p>
                <p className="text-xs text-muted-foreground">Doc.: {clienteDni ?? "—"}</p>
                {clienteId && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    disabled={loading}
                    onClick={() => setEditCliente(true)}
                  >
                    <UserCog className="h-3.5 w-3.5 mr-2" /> Corregir datos
                  </Button>
                )}
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Disfraz</span>
                <p className="font-medium">{disfrazNombre ?? "—"}</p>
                <p className="text-xs text-muted-foreground font-mono">{disfrazSku ?? "—"}</p>
              </div>
            </div>

            <p className="text-sm text-muted-foreground">
              El cliente declara haber leído y aceptado las condiciones del contrato. Firme con el dedo en
              el recuadro inferior. Puede borrar y volver a firmar las veces que sea necesario.
            </p>

            {ofrecerAutorizacionComercial && (
              <AutorizacionComercialCasilla id="autoriza-comercial" checked={autorizaComercial} onChange={setAutorizaComercial} disabled={loading} />
            )}

            <SignaturePad ref={padRef} height={340} onChange={(e) => setEmpty(e)} />

            <div className="flex justify-between items-center gap-2 flex-wrap">
              <Button variant="outline" size="lg" onClick={handleClear} disabled={empty || loading}>
                <Eraser className="h-4 w-4 mr-2" /> Borrar y volver a firmar
              </Button>
              <p className="text-xs text-muted-foreground hidden sm:block">
                Recomendación: coloque la tablet en orientación horizontal.
              </p>
            </div>

            <div className="rounded-md border bg-muted/20 p-3 flex items-start gap-3">
              <Checkbox
                id="acepta-terminos"
                checked={acepta}
                onCheckedChange={(v) => setAcepta(v === true)}
                disabled={loading}
                className="mt-0.5"
              />
              <div className="flex-1 space-y-2">
                <label
                  htmlFor="acepta-terminos"
                  className="text-sm font-medium leading-snug cursor-pointer block"
                >
                  El cliente acepta los términos y condiciones del contrato
                </label>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-primary"
                  onClick={() => setShowTerms(true)}
                >
                  <FileText className="h-3.5 w-3.5 mr-1" />
                  Ver términos y condiciones
                </Button>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="ghost" size="lg" onClick={onClose} disabled={loading}>
              <X className="h-4 w-4 mr-2" /> Cancelar
            </Button>
            <Button size="lg" onClick={handleConfirm} disabled={empty || !acepta || loading}>
              <FileSignature className="h-4 w-4 mr-2" />
              {loading ? "Guardando…" : "Confirmar firma y generar contrato"}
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
              <li key={i} className="pl-1">
                {c}
              </li>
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
