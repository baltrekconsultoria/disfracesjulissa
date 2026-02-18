import { useRef, useCallback } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X, Download, FileText } from "lucide-react";
import jsPDF from "jspdf";
import { APP_BASE_URL } from "@/lib/constants";

// 203 dpi constants
const DPI = 203;
const MM_TO_PX = DPI / 25.4; // ~7.992 px per mm
const QR_MM = 35;
const QR_PX = Math.round(QR_MM * MM_TO_PX); // 280
const QUIET_MM = 4;
const QUIET_PX = Math.round(QUIET_MM * MM_TO_PX); // 32
const LABEL_W_MM = QR_MM + QUIET_MM * 2; // 43
const TEXT_HEIGHT_PX = 80;
const LABEL_W_PX = QR_PX + QUIET_PX * 2; // 344
const LABEL_H_PX = QR_PX + QUIET_PX * 2 + TEXT_HEIGHT_PX; // 424
const LABEL_H_MM = Math.round(LABEL_H_PX / MM_TO_PX); // ~53

interface Props {
  open: boolean;
  onClose: () => void;
  disfrazId: string;
  sku: string;
  nombre: string;
  genero?: string;
  talla?: string;
  cantidadPiezas?: number;
}

export default function QRLabelPrint({ open, onClose, disfrazId, sku, nombre, genero, talla, cantidadPiezas }: Props) {
  const qrRef = useRef<HTMLCanvasElement>(null);

  const buildLabelCanvas = useCallback((): HTMLCanvasElement => {
    const canvas = document.createElement("canvas");
    canvas.width = LABEL_W_PX;
    canvas.height = LABEL_H_PX;
    const ctx = canvas.getContext("2d")!;

    // White background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, LABEL_W_PX, LABEL_H_PX);

    // Draw QR from the rendered QRCodeCanvas
    const qrCanvas = qrRef.current;
    if (qrCanvas) {
      ctx.drawImage(qrCanvas, QUIET_PX, QUIET_PX, QR_PX, QR_PX);
    }

    // SKU text
    const textY = QUIET_PX + QR_PX + QUIET_PX;
    ctx.fillStyle = "#000000";
    ctx.textAlign = "center";
    ctx.font = `bold ${Math.round(11 * MM_TO_PX / 2.83)}px monospace`; // ~11pt
    ctx.fillText(sku, LABEL_W_PX / 2, textY + 16);

    // Nombre text
    ctx.font = `${Math.round(8 * MM_TO_PX / 2.83)}px sans-serif`; // ~8pt
    const maxWidth = LABEL_W_PX - QUIET_PX * 2;
    let displayName = nombre.toUpperCase();
    if (ctx.measureText(displayName).width > maxWidth) {
      while (displayName.length > 0 && ctx.measureText(displayName + "…").width > maxWidth) {
        displayName = displayName.slice(0, -1);
      }
      displayName += "…";
    }
    ctx.fillText(displayName, LABEL_W_PX / 2, textY + 36);

    // Details line: Genero | Talla: X | N pzas
    const detailParts: string[] = [];
    if (genero) detailParts.push(genero);
    if (talla) detailParts.push(`Talla: ${talla}`);
    if (cantidadPiezas !== undefined) detailParts.push(`${cantidadPiezas} pza${cantidadPiezas !== 1 ? "s" : ""}`);
    if (detailParts.length > 0) {
      ctx.font = `${Math.round(7 * MM_TO_PX / 2.83)}px sans-serif`; // ~7pt
      const detailText = detailParts.join(" | ");
      ctx.fillText(detailText, LABEL_W_PX / 2, textY + 56);
    }

    return canvas;
  }, [sku, nombre, genero, talla, cantidadPiezas]);

  const exportPNG = useCallback(() => {
    const canvas = buildLabelCanvas();
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `etiqueta-${sku}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  }, [buildLabelCanvas, sku]);

  const exportPDF = useCallback(() => {
    const canvas = buildLabelCanvas();
    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: [LABEL_W_MM, LABEL_H_MM],
    });
    pdf.addImage(imgData, "PNG", 0, 0, LABEL_W_MM, LABEL_H_MM);
    pdf.save(`etiqueta-${sku}.pdf`);
  }, [buildLabelCanvas, sku]);

  const handlePrint = useCallback(() => {
    const canvas = buildLabelCanvas();
    const imgData = canvas.toDataURL("image/png");

    const printWindow = window.open("", "_blank", "width=400,height=500");
    if (!printWindow) return;

    printWindow.document.write(`<!DOCTYPE html><html><head>
      <title>Etiqueta ${sku}</title>
      <style>
        @page { size: ${LABEL_W_MM}mm ${LABEL_H_MM}mm; margin: 0; }
        * { margin: 0; padding: 0; }
        body { width: ${LABEL_W_MM}mm; height: ${LABEL_H_MM}mm; display:flex; align-items:center; justify-content:center; }
        img { width: ${LABEL_W_MM}mm; height: ${LABEL_H_MM}mm; image-rendering: pixelated; }
      </style>
    </head><body><img src="${imgData}" /></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => { printWindow.print(); printWindow.close(); }, 400);
  }, [buildLabelCanvas, sku]);

  // Preview scale: fit the 344px label into ~200px width
  const previewScale = 200 / LABEL_W_PX;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-lg">¡Disfraz Registrado!</DialogTitle>
          <DialogDescription>
            Imprime o descarga la etiqueta QR optimizada para impresora térmica 203 dpi.
          </DialogDescription>
        </DialogHeader>

        {/* Preview */}
        <div className="flex justify-center p-4 border rounded-lg bg-white">
          <div
            className="relative"
            style={{
              width: LABEL_W_PX * previewScale,
              height: LABEL_H_PX * previewScale,
            }}
          >
            <div
              style={{
                transform: `scale(${previewScale})`,
                transformOrigin: "top left",
                width: LABEL_W_PX,
                height: LABEL_H_PX,
                background: "#fff",
              }}
            >
              {/* Quiet zone top + QR */}
              <div style={{ paddingTop: QUIET_PX, display: "flex", justifyContent: "center" }}>
                <QRCodeCanvas
                  ref={qrRef}
                  value={`${APP_BASE_URL}/disfraz/${disfrazId}`}
                  size={QR_PX}
                  level="H"
                  marginSize={0}
                />
              </div>
              {/* Text area */}
              <div style={{ textAlign: "center", paddingTop: QUIET_PX }}>
                <p style={{ fontFamily: "monospace", fontWeight: "bold", fontSize: Math.round(11 * MM_TO_PX / 2.83), color: "#000" }}>
                  {sku}
                </p>
                <p style={{
                  fontFamily: "sans-serif",
                  fontSize: Math.round(8 * MM_TO_PX / 2.83),
                  color: "#000",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  maxWidth: LABEL_W_PX - QUIET_PX * 2,
                  margin: "0 auto",
                }}>
                  {nombre.toUpperCase()}
                </p>
                {(() => {
                  const parts: string[] = [];
                  if (genero) parts.push(genero);
                  if (talla) parts.push(`Talla: ${talla}`);
                  if (cantidadPiezas !== undefined) parts.push(`${cantidadPiezas} pza${cantidadPiezas !== 1 ? "s" : ""}`);
                  return parts.length > 0 ? (
                    <p style={{
                      fontFamily: "sans-serif",
                      fontSize: Math.round(7 * MM_TO_PX / 2.83),
                      color: "#000",
                      marginTop: 2,
                    }}>
                      {parts.join(" | ")}
                    </p>
                  ) : null;
                })()}
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-muted-foreground text-center">
          Etiqueta {LABEL_W_MM} × {LABEL_H_MM} mm · QR {QR_MM} mm · 203 dpi · Corrección nivel H
        </p>

        <div className="flex flex-wrap gap-2 justify-end">
          <Button variant="outline" onClick={onClose}>
            <X className="h-4 w-4 mr-1" /> Cerrar
          </Button>
          <Button variant="outline" onClick={exportPNG}>
            <Download className="h-4 w-4 mr-1" /> PNG
          </Button>
          <Button variant="outline" onClick={exportPDF}>
            <FileText className="h-4 w-4 mr-1" /> PDF
          </Button>
          <Button onClick={handlePrint}>
            <Printer className="h-4 w-4 mr-1" /> Imprimir
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
