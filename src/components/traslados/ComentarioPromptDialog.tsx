import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel: string;
  required?: boolean;
  onConfirm: (comentario: string) => Promise<void> | void;
  pending?: boolean;
}

export default function ComentarioPromptDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  required = false,
  onConfirm,
  pending = false,
}: Props) {
  const [text, setText] = useState("");

  const handleClose = () => {
    setText("");
    onClose();
  };

  const handleConfirm = async () => {
    if (required && !text.trim()) return;
    await onConfirm(text.trim());
    setText("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="space-y-2">
          <Label>Comentario {required ? "*" : "(opcional)"}</Label>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value.toUpperCase())}
            placeholder="OBSERVACIONES, ESTADO DEL EMPAQUE, INCIDENCIAS…"
            className="h-24 text-sm"
            maxLength={500}
            autoFocus
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>Cancelar</Button>
          <Button onClick={handleConfirm} disabled={pending || (required && !text.trim())}>
            {pending ? "Procesando…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
