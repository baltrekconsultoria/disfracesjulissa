import { useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  disfrazId: string;
  sku: string;
  nombre: string;
}

export default function QRLabelPrint({ open, onClose, disfrazId, sku, nombre }: Props) {
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;

    const printWindow = window.open("", "_blank", "width=400,height=400");
    if (!printWindow) return;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Etiqueta ${sku}</title>
        <style>
          @page {
            size: 50mm 30mm;
            margin: 0;
          }
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body {
            width: 50mm;
            height: 30mm;
            display: flex;
            align-items: center;
            justify-content: center;
            font-family: Arial, Helvetica, sans-serif;
          }
          .label {
            width: 48mm;
            height: 28mm;
            display: flex;
            flex-direction: row;
            align-items: center;
            gap: 2mm;
            padding: 1mm;
          }
          .qr { flex-shrink: 0; }
          .qr svg { width: 22mm !important; height: 22mm !important; }
          .info {
            flex: 1;
            display: flex;
            flex-direction: column;
            justify-content: center;
            overflow: hidden;
          }
          .sku {
            font-size: 10pt;
            font-weight: bold;
            letter-spacing: 0.5px;
          }
          .nombre {
            font-size: 7pt;
            margin-top: 1mm;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
        </style>
      </head>
      <body>
        <div class="label">
          <div class="qr">${content.querySelector(".qr-container")?.innerHTML}</div>
          <div class="info">
            <div class="sku">${sku}</div>
            <div class="nombre">${nombre}</div>
          </div>
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 300);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-lg">¡Disfraz Registrado!</DialogTitle>
          <DialogDescription>
            Imprime la etiqueta QR para identificar este disfraz.
          </DialogDescription>
        </DialogHeader>

        {/* Preview */}
        <div ref={printRef} className="flex items-center gap-4 p-4 border rounded-lg bg-white">
          <div className="qr-container flex-shrink-0">
            <QRCodeSVG value={disfrazId} size={88} level="M" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-bold text-base font-mono tracking-wide">{sku}</p>
            <p className="text-sm text-muted-foreground truncate">{nombre}</p>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Tamaño de etiqueta: 50 × 30 mm (etiqueta de ropa estándar).
        </p>

        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={onClose}>
            <X className="h-4 w-4 mr-1" /> Cerrar
          </Button>
          <Button onClick={handlePrint}>
            <Printer className="h-4 w-4 mr-1" /> Imprimir Etiqueta
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
