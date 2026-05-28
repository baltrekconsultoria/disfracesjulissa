import { useEffect, useRef, useCallback, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X, Download, FileText } from "lucide-react";
import jsPDF from "jspdf";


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

export interface BatchItem {
  disfrazId: string;
  sku: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  disfrazId: string;
  sku: string;
  nombre: string;
  genero?: string;
  talla?: string;
  cantidadPiezas?: number;
  // Cuando se registran N unidades del mismo disfraz, se pasa un batch con todos los SKUs.
  batch?: BatchItem[];
}

export default function QRLabelPrint({ open, onClose, disfrazId, sku, nombre, genero, talla, cantidadPiezas, batch }: Props) {
  const singleRef = useRef<HTMLCanvasElement>(null);
  const batchRefs = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const [ready, setReady] = useState(false);

  // Mark ready after first render so refs are populated
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => setReady(true), 50);
      return () => { clearTimeout(t); setReady(false); };
    }
  }, [open]);

  const items: BatchItem[] = batch && batch.length > 0
    ? batch
    : [{ disfrazId, sku }];
  const isBatch = !!(batch && batch.length > 1);

  const buildLabelCanvas = useCallback((item: BatchItem, qrCanvas: HTMLCanvasElement | null): HTMLCanvasElement => {
    const canvas = document.createElement("canvas");
    canvas.width = LABEL_W_PX;
    canvas.height = LABEL_H_PX;
    const ctx = canvas.getContext("2d")!;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, LABEL_W_PX, LABEL_H_PX);

    if (qrCanvas) {
      ctx.drawImage(qrCanvas, QUIET_PX, QUIET_PX, QR_PX, QR_PX);
    }

    const textY = QUIET_PX + QR_PX + QUIET_PX;
    ctx.fillStyle = "#000000";
    ctx.textAlign = "center";
    ctx.font = `bold ${Math.round(11 * MM_TO_PX / 2.83)}px monospace`;
    ctx.fillText(item.sku, LABEL_W_PX / 2, textY + 16);

    ctx.font = `${Math.round(8 * MM_TO_PX / 2.83)}px sans-serif`;
    const maxWidth = LABEL_W_PX - QUIET_PX * 2;
    let displayName = nombre.toUpperCase();
    if (ctx.measureText(displayName).width > maxWidth) {
      while (displayName.length > 0 && ctx.measureText(displayName + "…").width > maxWidth) {
        displayName = displayName.slice(0, -1);
      }
      displayName += "…";
    }
    ctx.fillText(displayName, LABEL_W_PX / 2, textY + 36);

    const detailParts: string[] = [];
    if (genero) detailParts.push(genero);
    if (talla) detailParts.push(`Talla: ${talla}`);
    if (cantidadPiezas !== undefined) detailParts.push(`${cantidadPiezas} pza${cantidadPiezas !== 1 ? "s" : ""}`);
    if (detailParts.length > 0) {
      ctx.font = `${Math.round(7 * MM_TO_PX / 2.83)}px sans-serif`;
      ctx.fillText(detailParts.join(" | "), LABEL_W_PX / 2, textY + 56);
    }

    return canvas;
  }, [nombre, genero, talla, cantidadPiezas]);

  const getQrCanvas = (item: BatchItem): HTMLCanvasElement | null => {
    if (isBatch) return batchRefs.current.get(item.disfrazId) ?? null;
    return singleRef.current;
  };

  const exportPNG = useCallback(() => {
    if (isBatch) {
      // Zip-less: descargar uno por uno como PNG separados puede ser molesto;
      // optamos por concatenar en una sola imagen vertical.
      const cols = Math.min(4, items.length);
      const rows = Math.ceil(items.length / cols);
      const sheet = document.createElement("canvas");
      sheet.width = LABEL_W_PX * cols;
      sheet.height = LABEL_H_PX * rows;
      const sctx = sheet.getContext("2d")!;
      sctx.fillStyle = "#fff";
      sctx.fillRect(0, 0, sheet.width, sheet.height);
      items.forEach((it, i) => {
        const c = buildLabelCanvas(it, getQrCanvas(it));
        sctx.drawImage(c, (i % cols) * LABEL_W_PX, Math.floor(i / cols) * LABEL_H_PX);
      });
      sheet.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `etiquetas-lote-${items.length}.png`;
        a.click();
        URL.revokeObjectURL(url);
      }, "image/png");
      return;
    }
    const canvas = buildLabelCanvas(items[0], getQrCanvas(items[0]));
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `etiqueta-${items[0].sku}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  }, [buildLabelCanvas, items, isBatch]);

  const exportPDF = useCallback(() => {
    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: [LABEL_W_MM, LABEL_H_MM],
    });
    items.forEach((it, idx) => {
      if (idx > 0) pdf.addPage([LABEL_W_MM, LABEL_H_MM], "portrait");
      const canvas = buildLabelCanvas(it, getQrCanvas(it));
      const imgData = canvas.toDataURL("image/png");
      pdf.addImage(imgData, "PNG", 0, 0, LABEL_W_MM, LABEL_H_MM);
    });
    pdf.save(isBatch ? `etiquetas-lote-${items.length}.pdf` : `etiqueta-${items[0].sku}.pdf`);
  }, [buildLabelCanvas, items, isBatch]);

  const handlePrint = useCallback(() => {
    const printWindow = window.open("", "_blank", "width=400,height=500");
    if (!printWindow) return;
    const imgs = items.map((it) => buildLabelCanvas(it, getQrCanvas(it)).toDataURL("image/png"));
    const escHtml = (s: string) =>
      s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
    const title = isBatch ? `Etiquetas (${items.length})` : `Etiqueta ${escHtml(items[0].sku)}`;

    printWindow.document.write(`<!DOCTYPE html><html><head>
      <title>${title}</title>
      <style>
        @page { size: ${LABEL_W_MM}mm ${LABEL_H_MM}mm; margin: 0; }
        * { margin: 0; padding: 0; }
        body { width: ${LABEL_W_MM}mm; }
        .label { width: ${LABEL_W_MM}mm; height: ${LABEL_H_MM}mm; display:flex; align-items:center; justify-content:center; page-break-after: always; }
        .label:last-child { page-break-after: auto; }
        img { width: ${LABEL_W_MM}mm; height: ${LABEL_H_MM}mm; image-rendering: pixelated; }
      </style>
    </head><body>${imgs.map((src) => `<div class="label"><img src="${escHtml(src)}" /></div>`).join("")}</body></html>`);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => { printWindow.print(); printWindow.close(); }, 400);
  }, [buildLabelCanvas, items, isBatch]);

  const previewScale = 200 / LABEL_W_PX;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={isBatch ? "max-w-2xl max-h-[90vh] overflow-y-auto" : "max-w-sm"}>
        <DialogHeader>
          <DialogTitle className="text-lg">
            {isBatch ? `¡${items.length} unidades registradas!` : "¡Disfraz Registrado!"}
          </DialogTitle>
          <DialogDescription>
            {isBatch
              ? `SKUs: ${items[0].sku} – ${items[items.length - 1].sku}. Cada unidad tiene su QR independiente.`
              : "Imprime o descarga la etiqueta QR optimizada para impresora térmica 203 dpi."}
          </DialogDescription>
        </DialogHeader>

        {isBatch ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 p-2 bg-muted/30 rounded-lg max-h-[40vh] overflow-y-auto">
            {items.map((it) => (
              <div key={it.disfrazId} className="flex flex-col items-center p-2 bg-white border rounded">
                <QRCodeCanvas
                  ref={(el) => { if (el) batchRefs.current.set(it.disfrazId, el); }}
                  value={it.disfrazId}
                  size={80}
                  level="M"
                  marginSize={0}
                />
                <p className="text-[10px] font-mono font-bold mt-1 text-foreground">{it.sku}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex justify-center p-4 border rounded-lg bg-white">
            <div className="relative" style={{ width: LABEL_W_PX * previewScale, height: LABEL_H_PX * previewScale }}>
              <div style={{ transform: `scale(${previewScale})`, transformOrigin: "top left", width: LABEL_W_PX, height: LABEL_H_PX, background: "#fff" }}>
                <div style={{ paddingTop: QUIET_PX, display: "flex", justifyContent: "center" }}>
                  <QRCodeCanvas ref={singleRef} value={items[0].disfrazId} size={QR_PX} level="M" marginSize={0} />
                </div>
                <div style={{ textAlign: "center", paddingTop: QUIET_PX }}>
                  <p style={{ fontFamily: "monospace", fontWeight: "bold", fontSize: Math.round(11 * MM_TO_PX / 2.83), color: "#000" }}>{items[0].sku}</p>
                  <p style={{ fontFamily: "sans-serif", fontSize: Math.round(8 * MM_TO_PX / 2.83), color: "#000", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: LABEL_W_PX - QUIET_PX * 2, margin: "0 auto" }}>{nombre.toUpperCase()}</p>
                  {(() => {
                    const parts: string[] = [];
                    if (genero) parts.push(genero);
                    if (talla) parts.push(`Talla: ${talla}`);
                    if (cantidadPiezas !== undefined) parts.push(`${cantidadPiezas} pza${cantidadPiezas !== 1 ? "s" : ""}`);
                    return parts.length > 0 ? (
                      <p style={{ fontFamily: "sans-serif", fontSize: Math.round(7 * MM_TO_PX / 2.83), color: "#000", marginTop: 2 }}>{parts.join(" | ")}</p>
                    ) : null;
                  })()}
                </div>
              </div>
            </div>
          </div>
        )}

        <p className="text-xs text-muted-foreground text-center">
          {isBatch
            ? `${items.length} etiquetas · ${LABEL_W_MM} × ${LABEL_H_MM} mm c/u · 203 dpi`
            : `Etiqueta ${LABEL_W_MM} × ${LABEL_H_MM} mm · QR ${QR_MM} mm · 203 dpi · Corrección nivel H`}
        </p>

        <div className="flex flex-wrap gap-2 justify-end">
          <Button variant="outline" onClick={onClose}>
            <X className="h-4 w-4 mr-1" /> Cerrar
          </Button>
          <Button variant="outline" onClick={exportPNG} disabled={!ready}>
            <Download className="h-4 w-4 mr-1" /> PNG
          </Button>
          <Button variant="outline" onClick={exportPDF} disabled={!ready}>
            <FileText className="h-4 w-4 mr-1" /> PDF
          </Button>
          <Button onClick={handlePrint} disabled={!ready}>
            <Printer className="h-4 w-4 mr-1" /> {isBatch ? `Imprimir ${items.length}` : "Imprimir"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
