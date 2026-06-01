import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Eraser, FileSignature, X } from "lucide-react";
import SignaturePad, { type SignaturePadHandle } from "./SignaturePad";

interface Props {
  open: boolean;
  onClose: () => void;
  numeroContrato?: string;
  clienteNombre?: string;
  clienteDni?: string | null;
  disfrazSku?: string;
  disfrazNombre?: string;
  /** Called with the PNG data URL when the user confirms. */
  onConfirm: (dataUrl: string) => Promise<void> | void;
  loading?: boolean;
}

export default function FirmaClienteDialog({
  open,
  onClose,
  numeroContrato,
  clienteNombre,
  clienteDni,
  disfrazSku,
  disfrazNombre,
  onConfirm,
  loading,
}: Props) {
  const padRef = useRef<SignaturePadHandle | null>(null);
  const [empty, setEmpty] = useState(true);

  const handleClear = () => {
    padRef.current?.clear();
    setEmpty(true);
  };

  const handleConfirm = async () => {
    if (!padRef.current || padRef.current.isEmpty()) return;
    const dataUrl = padRef.current.toDataURL();
    await onConfirm(dataUrl);
  };

  return (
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
              <p className="text-xs text-muted-foreground">DNI: {clienteDni ?? "—"}</p>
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

          <SignaturePad ref={padRef} height={340} onChange={(e) => setEmpty(e)} />

          <div className="flex justify-between items-center gap-2">
            <Button variant="outline" size="lg" onClick={handleClear} disabled={empty || loading}>
              <Eraser className="h-4 w-4 mr-2" /> Borrar y volver a firmar
            </Button>
            <p className="text-xs text-muted-foreground hidden sm:block">
              Recomendación: coloque la tablet en orientación horizontal.
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" size="lg" onClick={onClose} disabled={loading}>
            <X className="h-4 w-4 mr-2" /> Cancelar
          </Button>
          <Button size="lg" onClick={handleConfirm} disabled={empty || loading}>
            <FileSignature className="h-4 w-4 mr-2" />
            {loading ? "Guardando…" : "Confirmar firma y generar contrato"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
