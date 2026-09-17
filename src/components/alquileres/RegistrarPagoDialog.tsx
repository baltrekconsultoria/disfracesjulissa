import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Wallet } from "lucide-react";
import { useRegistrarPago } from "@/hooks/useAlquilerPagos";
import { MEDIOS_PAGO, money, round2, validarMontoPago } from "@/lib/pagos";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onClose: () => void;
  numeroContrato: string;
  saldoPendiente: number;
  medioPagoSugerido?: string | null;
}

export default function RegistrarPagoDialog({
  open,
  onClose,
  numeroContrato,
  saldoPendiente,
  medioPagoSugerido,
}: Props) {
  const registrar = useRegistrarPago();
  const [monto, setMonto] = useState("");
  const [medio, setMedio] = useState<string>("EFECTIVO");
  const [nota, setNota] = useState("");

  useEffect(() => {
    if (open) {
      setMonto(round2(saldoPendiente).toFixed(2));
      setMedio((medioPagoSugerido ?? "EFECTIVO").toUpperCase());
      setNota("");
    }
  }, [open, saldoPendiente, medioPagoSugerido]);

  const validacion = validarMontoPago(monto, saldoPendiente);

  const handleSave = async () => {
    if (!validacion.ok) {
      toast.error(validacion.error ?? "Monto inválido");
      return;
    }
    await registrar.mutateAsync({
      numero_contrato: numeroContrato,
      monto: validacion.monto,
      medio_pago: medio,
      nota: nota.trim() || null,
    });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-primary" /> Registrar pago — Contrato N° {numeroContrato}
          </DialogTitle>
          <DialogDescription>
            Saldo pendiente: <b>{money(saldoPendiente)}</b>. Al completar el saldo, el contrato
            queda CANCELADO y el PDF se imprime con el sello correspondiente.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label>Monto a cobrar (S/) *</Label>
            <Input
              type="number"
              inputMode="decimal"
              step="0.10"
              min="0"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
            />
            <div className="flex gap-2 mt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMonto(round2(saldoPendiente).toFixed(2))}
              >
                Cancelar saldo ({money(saldoPendiente)})
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMonto(round2(saldoPendiente / 2).toFixed(2))}
              >
                Mitad
              </Button>
            </div>
          </div>

          <div>
            <Label>Medio de pago</Label>
            <Select value={medio} onValueChange={setMedio}>
              <SelectTrigger>
                <SelectValue placeholder="Seleccione" />
              </SelectTrigger>
              <SelectContent>
                {MEDIOS_PAGO.map((m) => (
                  <SelectItem key={m} value={m}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>Nota (opcional)</Label>
            <Input
              value={nota}
              maxLength={120}
              placeholder="N° DE OPERACIÓN, OBSERVACIÓN…"
              onChange={(e) => setNota(e.target.value.toUpperCase())}
            />
          </div>

          {!validacion.ok && monto.trim() !== "" && (
            <p className="text-xs text-warning">{validacion.error}</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={registrar.isPending}>Cancelar</Button>
          <Button onClick={handleSave} disabled={!validacion.ok || registrar.isPending}>
            {registrar.isPending ? "Guardando…" : "Registrar pago"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
