import { useState } from "react";
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

interface Props {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  nombre: string;
}

export const MOTIVO_DESARMADO = "DESARMADO: PIEZAS REGRESAN AL ALMACÉN";

export default function BajaDialog({ open, onClose, onConfirm, nombre }: Props) {
  const [reason, setReason] = useState("");

  const handleConfirm = () => {
    onConfirm(reason.trim());
    setReason("");
  };

  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Dar de baja "{nombre}"?</AlertDialogTitle>
          <AlertDialogDescription>
            El disfraz será desactivado y no aparecerá en listados activos. 
            Esta acción se registra en el historial de auditoría.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2">
          <Label htmlFor="reason">Motivo de baja (opcional)</Label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-full border px-3 py-1 text-xs hover:bg-muted"
              onClick={() => setReason(MOTIVO_DESARMADO)}
            >
              Desarmado (piezas regresan al almacén)
            </button>
          </div>
          <Textarea
            id="reason"
            placeholder="Ej: Dañado irreparablemente, perdido, duplicado..."
            value={reason}
            onChange={(e) => setReason(e.target.value.toUpperCase())}
            maxLength={500}
            rows={3}
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onClose}>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={handleConfirm} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
            Confirmar Baja
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
