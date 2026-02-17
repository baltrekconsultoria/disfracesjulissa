import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ScanLine, CheckCircle2, XCircle, AlertTriangle, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useQRCodeLookup, isValidUUID } from "@/hooks/useQRCodes";
import { cn } from "@/lib/utils";

interface Props {
  onConfirm: (uuid: string) => void;
  onSkip: () => void;
}

export default function QRScanner({ onConfirm, onSkip }: Props) {
  const [input, setInput] = useState("");
  const trimmed = input.trim().toLowerCase();
  const isValid = isValidUUID(trimmed);

  const { data: lookup, isLoading, isError } = useQRCodeLookup(isValid ? trimmed : null);

  const handleInput = (value: string) => {
    // Clean pasted UUIDs - strip whitespace and common prefixes
    const cleaned = value.replace(/^\s+|\s+$/g, "");
    setInput(cleaned);
  };

  return (
    <div className="space-y-4">
      <div className="text-center space-y-2">
        <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
          <ScanLine className="h-8 w-8 text-primary" />
        </div>
        <h3 className="font-display text-lg font-semibold">Escanear QR Preimpreso</h3>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto">
          Escanea el código QR con la cámara o pega el UUID manualmente. El UUID se convertirá en el ID permanente del disfraz.
        </p>
      </div>

      <div>
        <Label htmlFor="qr-uuid">UUID del código QR</Label>
        <Input
          id="qr-uuid"
          placeholder="ej: a1b2c3d4-e5f6-7890-abcd-ef1234567890"
          value={input}
          onChange={(e) => handleInput(e.target.value)}
          className={cn(
            "font-mono text-sm",
            trimmed && !isValid && "border-destructive",
            lookup?.isAvailable && "border-success"
          )}
          maxLength={36}
          autoFocus
        />
      </div>

      {/* Validation feedback */}
      {trimmed && !isValid && (
        <div className="flex items-center gap-2 text-sm text-destructive">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>Formato UUID inválido. Debe ser: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx</span>
        </div>
      )}

      {isLoading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Verificando UUID...</span>
        </div>
      )}

      {isError && (
        <div className="flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" />
          <span>Error al verificar. Intenta de nuevo.</span>
        </div>
      )}

      {lookup && (
        <>
          {lookup.isAvailable && (
            <div className="rounded-lg border border-success/30 bg-success/5 p-4 space-y-3">
              <div className="flex items-center gap-2 text-success">
                <CheckCircle2 className="h-5 w-5" />
                <span className="font-medium text-sm">QR disponible — listo para asignar</span>
              </div>
              <div className="flex justify-center">
                <div className="bg-card p-3 rounded-lg border">
                  <QRCodeSVG value={trimmed} size={100} level="M" />
                  <p className="text-[10px] font-mono text-muted-foreground text-center mt-1 break-all">{trimmed}</p>
                </div>
              </div>
            </div>
          )}

          {lookup.existingDisfraz && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
              <div className="flex items-center gap-2 text-destructive">
                <XCircle className="h-5 w-5" />
                <span className="font-medium text-sm">UUID ya asignado a un disfraz</span>
              </div>
              <div className="mt-2 text-sm">
                <p><span className="text-muted-foreground">SKU:</span> <span className="font-mono">{lookup.existingDisfraz.sku}</span></p>
                <p><span className="text-muted-foreground">Nombre:</span> {lookup.existingDisfraz.nombre}</p>
              </div>
            </div>
          )}

          {lookup.notFound && !lookup.existingDisfraz && (
            <div className="rounded-lg border border-warning/30 bg-warning/5 p-4">
              <div className="flex items-center gap-2 text-warning">
                <AlertTriangle className="h-5 w-5" />
                <span className="font-medium text-sm">QR no encontrado en el sistema</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Este UUID no corresponde a ningún QR preimpreso registrado. Verifica que el código sea correcto o genera nuevos QRs primero.
              </p>
            </div>
          )}
        </>
      )}

      <div className="flex items-center justify-between pt-2">
        <Button variant="ghost" onClick={onSkip}>
          Alta sin QR
        </Button>
        <Button
          onClick={() => onConfirm(trimmed)}
          disabled={!lookup?.isAvailable}
        >
          Usar este QR
        </Button>
      </div>
    </div>
  );
}
